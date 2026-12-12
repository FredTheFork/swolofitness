@preconcurrency import AVFoundation
import Foundation
import SwiftUI
import UIKit

/// Camera controller for Moment capture.
///
/// On hardware that supports `AVCaptureMultiCamSession`, front and rear stills
/// are captured by one coordinated session. On every other device (including
/// simulators and older iPhones) the controller falls back to sequential
/// capture: rear, switch, front. If only one camera exists it captures that one.
/// No path assumes multi-camera support, and no capture failure crashes the UI.
final class MomentCamera: NSObject, ObservableObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    @Published private(set) var session = AVCaptureSession()
    @Published private(set) var supportsMultiCam = AVCaptureMultiCamSession.isMultiCamSupported
    @Published private(set) var hasFront = false
    @Published private(set) var hasRear = false
    @Published private(set) var busy = false
    @Published private(set) var frontImage: Data?
    @Published private(set) var rearImage: Data?
    @Published private(set) var capturedMode = "single"
    @Published private(set) var capturedAt = Date()
    @Published var error: String?

    private let queue = DispatchQueue(label: "com.swolo.moment.camera")
    private var multiSession: AVCaptureMultiCamSession?
    private var singleSession: AVCaptureSession?
    private var frontOutput: AVCapturePhotoOutput?
    private var rearOutput: AVCapturePhotoOutput?
    private var singleOutput: AVCapturePhotoOutput?
    private var currentInput: AVCaptureDeviceInput?
    private var singleCompletion: ((Data?) -> Void)?
    private var pending = 0
    private var fallbackRear: Data?

    func start() {
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        switch status {
        case .authorized:
            configure()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted { self?.configure() }
                    else { self?.error = "Camera access is off. Enable it in Settings to capture a Moment." }
                }
            }
        default:
            error = "Camera access is off. Enable it in Settings to capture a Moment."
        }
    }

    func stop() {
        queue.async { [weak self] in
            self?.multiSession?.stopRunning()
            self?.singleSession?.stopRunning()
        }
    }

    func retake() {
        frontImage = nil
        rearImage = nil
        fallbackRear = nil
        capturedMode = "single"
        error = nil
        // Keep the configured session. Starting again here built a second
        // multi-camera session while the first was still running.
        if session.inputs.isEmpty { start() }
    }

    var hasCapture: Bool { frontImage != nil || rearImage != nil }

    var captured: CapturedMoment? {
        guard frontImage != nil || rearImage != nil else { return nil }
        return CapturedMoment(
            front: frontImage,
            rear: rearImage,
            mode: capturedMode,
            capturedAt: capturedAt
        )
    }

    func capture() {
        guard !busy else { return }
        error = nil
        busy = true
        capturedAt = Date()
        fallbackRear = nil
        if supportsMultiCam, let multi = multiSession, frontOutput != nil, rearOutput != nil {
            capturedMode = "dual"
            pending = 2
            let settings = AVCapturePhotoSettings()
            settings.flashMode = .off
            multi.beginConfiguration()
            multi.commitConfiguration()
            frontOutput?.capturePhoto(with: settings, delegate: self)
            rearOutput?.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
        } else if hasFront && hasRear {
            capturedMode = "sequential"
            captureSequential()
        } else {
            capturedMode = "single"
            captureSingle(position: hasRear ? .back : .front) { [weak self] data in
                guard let self else { return }
                DispatchQueue.main.async {
                    if self.hasResponsibleCamera(self.session) {
                        if self.hasRear { self.rearImage = data } else { self.frontImage = data }
                    }
                    self.busy = false
                }
            }
        }
    }

    private func hasResponsibleCamera(_ session: AVCaptureSession) -> Bool {
        !session.inputs.isEmpty
    }

    private func configure() {
        queue.async { [weak self] in
            guard let self else { return }
            self.hasFront = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
            self.hasRear = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil
            if AVCaptureMultiCamSession.isMultiCamSupported, self.hasFront, self.hasRear {
                self.configureMulti()
            } else {
                self.configureSingle(position: self.hasRear ? .back : .front)
            }
        }
    }

    private func configureMulti() {
        let multi = AVCaptureMultiCamSession()
        multi.beginConfiguration()
        multi.sessionPreset = .photo
        guard
            let front = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
            let rear = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
            let frontInput = try? AVCaptureDeviceInput(device: front),
            let rearInput = try? AVCaptureDeviceInput(device: rear),
            multi.canAddInput(frontInput),
            multi.canAddInput(rearInput)
        else {
            multi.commitConfiguration()
            configureSingle(position: hasRear ? .back : .front)
            return
        }
        let frontOutput = AVCapturePhotoOutput()
        let rearOutput = AVCapturePhotoOutput()
        guard multi.canAddOutput(frontOutput), multi.canAddOutput(rearOutput) else {
            multi.commitConfiguration()
            configureSingle(position: hasRear ? .back : .front)
            return
        }
        multi.addInput(frontInput)
        multi.addInput(rearInput)
        multi.addOutput(frontOutput)
        multi.addOutput(rearOutput)
        multi.commitConfiguration()
        self.multiSession = multi
        self.frontOutput = frontOutput
        self.rearOutput = rearOutput
        DispatchQueue.main.async {
            self.session = multi
            self.supportsMultiCam = true
        }
        multi.startRunning()
    }

    private func configureSingle(position: AVCaptureDevice.Position, completion: (() -> Void)? = nil) {
        let run = { [weak self] in
            guard let self else { return }
            let single = self.singleSession ?? AVCaptureSession()
            single.beginConfiguration()
            single.sessionPreset = .photo
            for input in single.inputs { single.removeInput(input) }
            for output in single.outputs { single.removeOutput(output) }
            guard
                let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
                let input = try? AVCaptureDeviceInput(device: device),
                single.canAddInput(input)
            else {
                single.commitConfiguration()
                DispatchQueue.main.async { self.error = "No camera is available on this device." }
                completion?()
                return
            }
            let output = AVCapturePhotoOutput()
            guard single.canAddOutput(output) else {
                single.commitConfiguration()
                DispatchQueue.main.async { self.error = "This camera cannot take photos." }
                completion?()
                return
            }
            single.addInput(input)
            single.addOutput(output)
            single.commitConfiguration()
            self.currentInput = input
            self.singleOutput = output
            self.singleSession = single
            DispatchQueue.main.async {
                if self.session !== single { self.session = single }
                self.supportsMultiCam = false
            }
            if !single.isRunning { single.startRunning() }
            completion?()
        }
        if Thread.isMainThread && queue === DispatchQueue.main {
            run()
        } else {
            queue.async(execute: run)
        }
    }

    private func captureSingle(position: AVCaptureDevice.Position, completion: @escaping (Data?) -> Void) {
        configureSingle(position: position) { [weak self] in
            guard let self, let output = self.singleOutput else {
                completion(nil)
                return
            }
            self.singleCompletion = completion
            let settings = AVCapturePhotoSettings()
            settings.flashMode = .off
            output.capturePhoto(with: settings, delegate: self)
        }
    }

    private func captureSequential() {
        captureSingle(position: .back) { [weak self] rear in
            guard let self else { return }
            guard let rear else {
                self.captureSingle(position: .front) { [weak self] front in
                    DispatchQueue.main.async {
                        self?.frontImage = front
                        self?.busy = false
                    }
                }
                return
            }
            self.fallbackRear = rear
            // A short settle interval lets the single session switch lenses
            // before the second still. This is the documented fallback for
            // devices without true concurrent capture.
            self.queue.asyncAfter(deadline: .now() + 0.45) {
                self.captureSingle(position: .front) { [weak self] front in
                    guard let self else { return }
                    DispatchQueue.main.async {
                        self.rearImage = self.fallbackRear
                        self.frontImage = front
                        self.busy = false
                        if front == nil, self.rearImage != nil {
                            self.capturedMode = "single"
                        }
                    }
                }
            }
        }
    }

    func photoOutput(
        _ output: AVCapturePhotoOutput,
        didFinishProcessingPhoto photo: AVCapturePhoto,
        error: Error?
    ) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        queue.async { [weak self] in
            guard let self else { return }
            if self.supportsMultiCam {
                DispatchQueue.main.async {
                    if output === self.frontOutput { self.frontImage = data }
                    if output === self.rearOutput { self.rearImage = data }
                    self.pending -= 1
                    if self.pending <= 0 {
                        self.pending = 0
                        self.busy = false
                        if self.frontImage == nil && self.rearImage == nil {
                            self.error = "The camera could not capture this Moment. Try again."
                        }
                    }
                }
            } else {
                let completion = self.singleCompletion
                self.singleCompletion = nil
                completion?(data)
            }
        }
    }
}

struct MomentCameraPreview: UIViewRepresentable {
    let session: AVCaptureSession
    let position: AVCaptureDevice.Position

    func makeUIView(context: Context) -> PreviewUIView {
        let view = PreviewUIView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        if let connection = view.previewLayer.connection,
           connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = position == .front
        }
        return view
    }

    func updateUIView(_ uiView: PreviewUIView, context: Context) {
        uiView.previewLayer.session = session
    }

    final class PreviewUIView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer {
            // `layerClass` guarantees this type; the guarded branch keeps a
            // runtime mismatch from crashing the camera surface.
            if let preview = layer as? AVCaptureVideoPreviewLayer {
                return preview
            }
            assertionFailure("PreviewUIView must be backed by AVCaptureVideoPreviewLayer")
            return AVCaptureVideoPreviewLayer()
        }
    }
}
