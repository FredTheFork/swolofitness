import PhotosUI
import SwiftUI
import SwoloUI

/// Evidence upload for a professional qualification. The server validates the
/// media and the staff review decides the status, so this screen never claims
/// that a qualification is approved.
struct QualificationView: View {
    @ObservedObject var model: TrainersModel
    @Environment(\.dismiss) private var dismiss

    @State private var title = ""
    @State private var issuer = ""
    @State private var issuedAt = ""
    @State private var expiresAt = ""
    @State private var photoItem: PhotosPickerItem?
    @State private var evidence: Data?
    @State private var localError: String?

    private var canSubmit: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !issuer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && evidence != nil
            && model.busy == nil
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Qualification") {
                    TextField("Title", text: $title)
                    TextField("Issuer", text: $issuer)
                    TextField("Issued (YYYY-MM-DD, optional)", text: $issuedAt)
                        .textInputAutocapitalization(.never)
                    TextField("Expires (YYYY-MM-DD, optional)", text: $expiresAt)
                        .textInputAutocapitalization(.never)
                }
                Section("Evidence") {
                    PhotosPicker(
                        photoItem == nil ? "Choose a certificate photo" : "Replace photo",
                        selection: $photoItem,
                        matching: .images
                    )
                    if evidence != nil {
                        Text("Evidence ready. It is uploaded privately and reviewed by staff.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    if let localError {
                        Text(localError)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.danger)
                    }
                }
                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            if model.busy != nil {
                                ProgressView()
                            }
                            Text(model.busy != nil ? "Submitting…" : "Submit for review")
                        }
                    }
                    .disabled(!canSubmit)
                }
                if let error = model.error {
                    Section {
                        Text(error)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.danger)
                    }
                }
            }
            .swoloPlainSurface()
            .navigationTitle("Qualification")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                Task {
                    do {
                        guard let data = try await item.loadTransferable(type: Data.self) else {
                            localError = "That file could not be read."
                            return
                        }
                        evidence = data
                        localError = nil
                    } catch {
                        localError = "That file could not be read."
                    }
                }
            }
        }
    }

    private func submit() async {
        guard let evidence else { return }
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedIssuer = issuer.trimmingCharacters(in: .whitespacesAndNewlines)
        let issued = issuedAt.trimmingCharacters(in: .whitespacesAndNewlines)
        let expires = expiresAt.trimmingCharacters(in: .whitespacesAndNewlines)
        let accepted = await model.submitQualification(
            title: trimmedTitle,
            issuer: trimmedIssuer,
            issuedAt: issued.isEmpty ? nil : issued,
            expiresAt: expires.isEmpty ? nil : expires,
            evidence: evidence,
            contentType: contentType(for: evidence)
        )
        if accepted {
            dismiss()
        }
    }

    /// The declared type must match the bytes the server will decode.
    private func contentType(for data: Data) -> String {
        if data.starts(with: [UInt8]([0x89, 0x50, 0x4E, 0x47])) {
            return "image/png"
        }
        if data.count > 12,
           data[0..<4] == Data([0x52, 0x49, 0x46, 0x46]),
           data[8..<12] == Data([0x57, 0x45, 0x42, 0x50]) {
            return "image/webp"
        }
        if data.count > 12, data[4..<8] == Data([0x66, 0x74, 0x79, 0x70]) {
            return "image/heic"
        }
        return "image/jpeg"
    }
}
