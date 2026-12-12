import SwiftUI
import SwoloSession
import SwoloUI
import UIKit

@MainActor
public struct MomentsView: View {
    @StateObject private var store: MomentStore
    @State private var cameraPresented = false
    @State private var commentsMoment: Moment?
    private let clubId: UUID?

    public init(baseURL: URL, session: SessionManager, clientVersion: String, clubId: UUID? = nil) {
        self.clubId = clubId
        _store = StateObject(wrappedValue: MomentStore(
            baseURL: baseURL,
            session: session,
            clientVersion: clientVersion
        ))
    }

    private var title: String {
        clubId == nil ? "Moments" : "Club Moments"
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    SwoloHeader(title, eyebrow: "Camera") {
                        SwoloIconButton("camera.fill", label: "Capture a Moment") {
                            cameraPresented = true
                        }
                    }
                    captureCard
                    if let error = store.error {
                        SwoloNotice(error, isError: true)
                    }
                    if store.moments.isEmpty && !store.loading {
                        SwoloEmptyState(
                            "No Moments yet",
                            message: "Share a genuine moment from your training. Front and rear cameras capture together where your device supports it, and sequentially where it does not.",
                            systemImage: "camera"
                        )
                    }
                    ForEach(store.moments) { moment in
                        MomentCard(
                            moment: moment,
                            onReact: { Task { await store.react(moment) } },
                            onComments: { commentsMoment = moment },
                            onDelete: { Task { await store.delete(moment) } },
                            onReport: { Task { await store.report(moment) } }
                        )
                        .onAppear {
                            if moment.id == store.moments.last?.id {
                                Task { await store.loadMore() }
                            }
                        }
                    }
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.top, 8)
            }
            .swoloCanvas()
            .refreshable { await store.load(clubId: clubId) }
            .task { await store.load(clubId: clubId) }
            .toolbar(.hidden, for: .navigationBar)
            .fullScreenCover(isPresented: $cameraPresented) {
                MomentCameraView(store: store, clubId: clubId)
            }
            .sheet(item: $commentsMoment) { moment in
                MomentCommentsSheet(store: store, moment: moment)
            }
        }
    }

    private var captureCard: some View {
        SwoloCard {
            if let prompt = store.prompt {
                Text("Today's prompt").swoloEyebrow()
                Text(prompt.text)
                    .font(SwoloType.title)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Optional. Post only if you want to.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            } else {
                Text("Your training, as it happened").swoloEyebrow()
                Text("Capture a Moment")
                    .font(SwoloType.title)
                    .foregroundStyle(SwoloPalette.textPrimary)
            }
            SwoloPrimaryButton("Capture a Moment", systemImage: "camera.fill") {
                cameraPresented = true
            }
            Text(
                "Front and rear cameras capture together where your device supports it, and sequentially where it does not."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textTertiary)
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

@MainActor
private struct MomentCard: View {
    let moment: Moment
    let onReact: () -> Void
    let onComments: () -> Void
    let onDelete: () -> Void
    let onReport: () -> Void

    private var front: MomentMedia? { moment.media.first { $0.lens == "front" } }
    private var rear: MomentMedia? { moment.media.first { $0.lens == "rear" } }

    private var captureLabel: String {
        switch moment.captureMode {
        case "dual": return "Dual"
        case "sequential": return "Sequential"
        default: return "Single"
        }
    }

    var body: some View {
        SwoloCard {
            header
            media
            if let caption = moment.caption, !caption.isEmpty {
                Text(caption)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            actionRow
        }
    }

    private var header: some View {
        HStack(spacing: 10) {
            SwoloAvatar(url: moment.author?.avatarUrl, size: 38)
            VStack(alignment: .leading, spacing: 1) {
                Text(moment.author?.displayName ?? "SWOLO member")
                    .font(SwoloType.headline)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .lineLimit(1)
                Text(moment.capturedAt.formatted(.relative(presentation: .numeric)))
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            Spacer(minLength: 6)
            SwoloChip(captureLabel, systemImage: "camera")
            captureMenu
        }
    }

    private var captureMenu: some View {
        Menu {
            Button("Report", action: onReport)
            Button("Remove my Moment", role: .destructive, action: onDelete)
        } label: {
            Image(systemName: "ellipsis")
                .swoloFont(15, weight: .semibold)
                .foregroundStyle(SwoloPalette.textSecondary)
                .frame(width: 32, height: 32)
                .background(SwoloPalette.glass)
                .clipShape(Circle())
        }
        .accessibilityLabel("Moment actions")
    }

    private var media: some View {
        ZStack(alignment: .bottomTrailing) {
            if let rear, let url = rear.url {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    SwoloPalette.inkRaised
                }
                .frame(maxWidth: .infinity)
                .frame(height: 360)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
            }
            if let front, let url = front.url {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    SwoloPalette.inkRaised
                }
                .frame(width: 108, height: 148)
                .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                        .stroke(SwoloPalette.paper, lineWidth: 2)
                )
                .padding(12)
            }
        }
    }

    private var actionRow: some View {
        HStack(spacing: 8) {
            SwoloChip(
                "\(moment.reactionCount)",
                systemImage: moment.viewerReacted ? "heart.fill" : "heart",
                selected: moment.viewerReacted,
                action: onReact
            )
            SwoloChip(
                "\(moment.commentCount)",
                systemImage: "bubble.right",
                action: onComments
            )
            Spacer(minLength: 0)
            Text(moment.visibility)
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
                .lineLimit(1)
        }
    }
}

@MainActor
private struct MomentCameraView: View {
    @ObservedObject var store: MomentStore
    let clubId: UUID?
    @StateObject private var camera = MomentCamera()
    @Environment(\.dismiss) private var dismiss
    @State private var caption = ""
    @State private var visibility = "followers"
    @State private var clubText = ""
    @State private var showingPublish = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let captured = camera.captured {
                capturedPreview(captured)
            } else {
                MomentCameraPreview(session: camera.session, position: .back)
                    .ignoresSafeArea()
                VStack {
                    header
                    Spacer()
                    modeBadge
                    captureButton
                }
            }
        }
        .onAppear { camera.start() }
        .onDisappear { camera.stop() }
        .statusBarHidden()
        .sheet(isPresented: $showingPublish) {
            publishForm
        }
    }

    private var header: some View {
        HStack {
            Button { dismiss() } label: {
                Image(systemName: "xmark").font(.title3.bold()).padding(12)
                    .background(.black.opacity(0.45), in: Circle()).foregroundStyle(.white)
            }
            Spacer()
            Text(camera.supportsMultiCam ? "Dual camera available" : "Sequential camera mode")
                .font(.caption.bold()).foregroundStyle(.white)
                .padding(.horizontal, 10).padding(.vertical, 6)
                .background(.black.opacity(0.45), in: Capsule())
            Spacer()
            Color.clear.frame(width: 44, height: 44)
        }
        .padding()
    }

    private var modeBadge: some View {
        VStack(spacing: 6) {
            if let error = camera.error {
                Text(error)
                    .font(.footnote).multilineTextAlignment(.center)
                    .padding(10)
                    .background(
                        SwoloPalette.danger.opacity(0.8),
                        in: RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                    )
                    .foregroundStyle(.white)
                    .padding(.horizontal)
            }
            Text(camera.supportsMultiCam
                 ? "Front and rear capture together."
                 : "This device captures front and rear one after the other. Hold still between the two shots.")
                .font(.caption2).foregroundStyle(.white.opacity(0.85))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 30)
        }
    }

    private var captureButton: some View {
        Button {
            camera.capture()
        } label: {
            ZStack {
                Circle().stroke(.white, lineWidth: 4).frame(width: 78, height: 78)
                Circle().fill(camera.busy ? .gray : .white).frame(width: 62, height: 62)
                if camera.busy { ProgressView().tint(.black) }
            }
        }
        .disabled(camera.busy)
        .padding(.bottom, 30)
        .accessibilityLabel("Capture Moment")
    }

    @ViewBuilder
    private func capturedPreview(_ captured: CapturedMoment) -> some View {
        VStack(spacing: 16) {
            HStack {
                Button("Retake") {
                    camera.retake()
                }
                .foregroundStyle(.white)
                Spacer()
                Text(captured.mode == "dual" ? "Dual capture" : captured.mode == "sequential" ? "Sequential capture" : "Single capture")
                    .font(.caption.bold()).foregroundStyle(.white)
                Spacer()
                Button("Publish") { showingPublish = true }
                    .foregroundStyle(.white)
                    .disabled(store.publishing)
            }
            .padding(.horizontal)
            HStack(spacing: 12) {
                if let rear = camera.rearImage, let image = UIImage(data: rear) {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(maxWidth: .infinity, maxHeight: 520).clipped()
                        .clipShape(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                        )
                }
                if let front = camera.frontImage, let image = UIImage(data: front) {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: 130, height: 200).clipped()
                        .clipShape(
                            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                        )
                }
            }
            .padding(.horizontal)
            Spacer()
            Text("Captured \(captured.capturedAt.formatted(date: .omitted, time: .shortened)). Timestamp is stored with the Moment.")
                .font(.caption2).foregroundStyle(.white.opacity(0.7))
        }
        .padding(.top)
    }

    private var publishForm: some View {
        NavigationStack {
            Form {
                if let prompt = store.prompt {
                    Section("Prompt") { Text(prompt.text) }
                }
                Section("Caption") {
                    TextField("Say something about this moment", text: $caption, axis: .vertical)
                        .lineLimit(2...5)
                        .textFieldStyle(SwoloFieldStyle())
                }
                Section("Audience") {
                    Picker("Who can see this", selection: $visibility) {
                        Text("Followers").tag("followers")
                        Text("Connections").tag("connections")
                        Text("Everyone").tag("public")
                        Text("Club only").tag("club")
                    }
                }
                if visibility == "club" || clubId != nil {
                    Section("Club") {
                        TextField("Club ID", text: $clubText)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                            .disabled(clubId != nil)
                        Text("Club Moments are visible only to members of that club. The server verifies membership before publishing or reading.")
                            .font(.footnote).foregroundStyle(SwoloPalette.textSecondary)
                    }
                }
                if let error = store.error {
                    Section {
                        SwoloNotice(error, isError: true)
                    }
                }
                Section {
                    SwoloPrimaryButton(
                        store.publishing ? "Publishing…" : "Publish Moment",
                        busy: store.publishing
                    ) {
                        publish()
                    }
                    .disabled(store.publishing || camera.captured == nil)
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("Publish Moment")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Back") { showingPublish = false }
                }
            }
        }
    }

    private func publish() {
        guard let captured = camera.captured else { return }
        let selectedClub: UUID?
        if let clubId {
            selectedClub = clubId
        } else if visibility == "club" {
            selectedClub = UUID(uuidString: clubText)
        } else {
            selectedClub = nil
        }
        if visibility == "club" && selectedClub == nil {
            store.error = "Enter a valid club ID or choose another audience."
            return
        }
        Task {
            let ok = await store.publish(
                capture: captured,
                visibility: visibility,
                caption: caption,
                clubId: selectedClub
            )
            if ok {
                showingPublish = false
                dismiss()
            }
        }
    }
}

@MainActor
private struct MomentCommentsSheet: View {
    @ObservedObject var store: MomentStore
    let moment: Moment
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            List(store.comments) { comment in
                VStack(alignment: .leading, spacing: 3) {
                    Text(comment.author?.displayName ?? "Member")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(comment.body)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(comment.createdAt, style: .relative)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                .listRowBackground(SwoloPalette.inkElevated)
                .swipeActions {
                    Button("Delete", role: .destructive) {
                        Task { await store.deleteComment(comment) }
                    }
                }
            }
            .swoloPlainSurface()
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 10) {
                    TextField("Add a comment", text: $draft)
                        .textFieldStyle(SwoloFieldStyle())
                    SwoloChip("Send", systemImage: "paperplane", selected: true) {
                        let text = draft
                        draft = ""
                        Task { await store.comment(moment, body: text) }
                    }
                    .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                .padding()
                .background(SwoloPalette.ink)
            }
            .navigationTitle("Comments")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar { Button("Done") { dismiss() } }
            .task { await store.loadComments(moment) }
        }
    }
}
