import AVKit
import PhotosUI
import SwoloUI
import SwoloSession
import SwiftUI

@MainActor
public struct MessagesView: View {
    @StateObject private var store: MessageStore
    @State private var showRequests = false
    @State private var showInvites = false
    @State private var showNewGroup = false
    @State private var showNewDirect = false
    @State private var showArchived = false

    public init(baseURL: URL, realtimeURL: URL, session: SessionManager, clientVersion: String) {
        _store = StateObject(wrappedValue: MessageStore(
            baseURL: baseURL,
            realtimeURL: realtimeURL,
            session: session,
            clientVersion: clientVersion,
            deviceId: DeviceIdentity.installationId()
        ))
    }

    public var body: some View {
        NavigationStack {
            List {
                Section {
                    header
                }
                if let error = store.error {
                    Section {
                        SwoloNotice(error, isError: true)
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                    }
                }
                if !store.invites.isEmpty {
                    Section {
                        ForEach(store.invites) { invite in
                            InvitationRow(
                                title: invite.title ?? "Group invitation",
                                subtitle: invite.inviter?.displayName ?? "A member invited you",
                                onAccept: { Task { await store.accept(invite) } },
                                onDecline: { Task { await store.decline(invite) } }
                            )
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                        }
                    } header: {
                        Text("Invitations").swoloEyebrow()
                    }
                }
                Section {
                    if store.conversations.isEmpty && !store.loading {
                        SwoloEmptyState(
                            "No conversations yet",
                            message: "Start a private conversation or create a group.",
                            systemImage: "bubble.left.and.bubble.right"
                        )
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                    }
                    ForEach(store.conversations) { conversation in
                        NavigationLink {
                            MessageThreadView(store: store, conversation: conversation)
                        } label: {
                            ConversationRow(conversation: conversation)
                        }
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                        .swipeActions {
                            Button(conversation.archived ? "Unarchive" : "Archive") {
                                Task { await store.archive(conversation, archived: !conversation.archived) }
                            }
                            Button(conversation.mutedUntil == nil ? "Mute" : "Unmute") {
                                Task { await store.mute(conversation, muted: conversation.mutedUntil == nil) }
                            }
                        }
                    }
                } header: {
                    Text("Inbox").swoloEyebrow()
                }
                if !store.archivedConversations.isEmpty {
                    Section {
                        ForEach(store.archivedConversations) { conversation in
                            NavigationLink {
                                MessageThreadView(store: store, conversation: conversation)
                            } label: {
                                ConversationRow(conversation: conversation)
                            }
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                        }
                    } header: {
                        Text("Archived").swoloEyebrow()
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(SwoloCanvasBackground())
            .safeAreaInset(edge: .bottom, spacing: 0) {
            }
            .refreshable { await store.load() }
            .task { await store.load() }
            .sheet(isPresented: $showRequests) {
                RequestsView(store: store)
            }
            .sheet(isPresented: $showNewGroup) {
                NewGroupView(store: store)
            }
            .sheet(isPresented: $showNewDirect) {
                NewDirectView(store: store)
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 12) {
            SwoloHeader("Messages", eyebrow: "Inbox")
            HStack(spacing: 8) {
                SwoloIconButton(
                    "person.crop.circle.badge.questionmark",
                    label: "Requests"
                ) { showRequests = true }
                SwoloIconButton("square.and.pencil", label: "New message") { showNewDirect = true }
                SwoloIconButton("plus", label: "New group") { showNewGroup = true }
                Spacer()
            }
        }
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 8, trailing: 20))
    }
}

@MainActor
private struct InvitationRow: View {
    let title: String
    let subtitle: String
    let onAccept: () -> Void
    let onDecline: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(SwoloType.headline)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .lineLimit(1)
                Text(subtitle)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            SwoloChip("Accept", selected: true, action: onAccept)
            SwoloChip("Decline", action: onDecline)
        }
        .padding(14)
        .background(SwoloPalette.inkElevated)
        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                .stroke(SwoloPalette.hairline, lineWidth: 1)
        )
    }
}

@MainActor
private struct ConversationRow: View {
    let conversation: Conversation

    var body: some View {
        HStack(spacing: 12) {
            SwoloAvatar(url: conversation.avatarUrl, size: 48)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 5) {
                    Text(conversation.displayTitle)
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .lineLimit(1)
                    if conversation.mutedUntil != nil {
                        Image(systemName: "bell.slash.fill")
                            .swoloFont(10, weight: .semibold)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    Spacer(minLength: 4)
                    Text(conversation.updatedAt, style: .relative)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
                Text(conversation.lastMessagePreview ?? "No messages yet")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .lineLimit(1)
            }
            if conversation.unreadCount > 0 {
                Text("\(conversation.unreadCount)")
                    .swoloFont(11, weight: .bold)
                    .foregroundStyle(SwoloPalette.textInverse)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(SwoloPalette.paper)
                    .clipShape(
                        RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                    )
            }
        }
        .padding(14)
        .background(SwoloPalette.inkElevated)
        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                .stroke(SwoloPalette.hairline, lineWidth: 1)
        )
    }
}

@MainActor
private struct MessageThreadView: View {
    @ObservedObject var store: MessageStore
    let conversation: Conversation
    @State private var draft = ""
    @State private var photo: PhotosPickerItem?
    @State private var replyTo: Message?
    @State private var reportTarget: Message?
    @State private var editingMessage: Message?
    @State private var editText = ""
    @State private var showMembers = false

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    if store.hasMore {
                        Button("Load earlier messages") {
                            Task { await store.loadOlder() }
                        }
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .frame(maxWidth: .infinity)
                    }
                    ForEach(store.messages) { message in
                        MessageBubble(
                            message: message,
                            isMine: message.sender?.userId == conversation.viewer
                        )
                        .id(message.id)
                        .contextMenu {
                            Button("Reply") { replyTo = message }
                            Button("React") { Task { await store.react(message) } }
                            if message.sender?.userId == conversation.viewer {
                                Button("Edit") {
                                    editingMessage = message
                                    editText = message.body ?? ""
                                }
                                Button("Delete", role: .destructive) {
                                    Task { await store.delete(message) }
                                }
                            } else {
                                Button("Report", role: .destructive) { reportTarget = message }
                                if let sender = message.sender {
                                    Button("Block \(sender.displayName)", role: .destructive) {
                                        Task { await store.block(sender.userId) }
                                    }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.vertical, 12)
            }
            .swoloCanvas()
            .onChange(of: store.messages.count) {
                if let last = store.messages.last {
                    withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            composer
        }
        .navigationTitle(conversation.displayTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbar {
            if conversation.isGroup {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Members") { showMembers = true }
                        .foregroundStyle(SwoloPalette.textPrimary)
                }
            }
        }
        .sheet(isPresented: $showMembers) {
            if let current = store.selected {
                GroupMembersView(store: store, conversation: current)
            }
        }
        .task { await store.open(conversation) }
        .onDisappear { store.closeConversation() }
        .alert("Report message", isPresented: Binding(
            get: { reportTarget != nil },
            set: { if !$0 { reportTarget = nil } }
        )) {
            Button("Report spam", role: .destructive) {
                if let reportTarget { Task { await store.report(reportTarget, reason: "spam") } }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Reports are reviewed by the safety team. The other member is not told who reported them.")
        }
        .alert("Edit message", isPresented: Binding(
            get: { editingMessage != nil },
            set: { if !$0 { editingMessage = nil } }
        )) {
            TextField("Message", text: $editText, axis: .vertical)
            Button("Save") {
                if let editingMessage {
                    Task { await store.edit(editingMessage, body: editText) }
                }
                self.editingMessage = nil
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    private var composer: some View {
        VStack(spacing: 6) {
            if let replyTo {
                HStack {
                    Text("Replying to \(replyTo.sender?.displayName ?? "message")")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    Spacer()
                    Button("Cancel") { self.replyTo = nil }
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.accent)
                }
                .padding(.horizontal, 20)
            }
            if store.isPeerTyping(conversation) {
                Text("Typing…")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 24)
                    .transition(.opacity)
            }
            HStack(spacing: 8) {
                PhotosPicker(selection: $photo, matching: .any(of: [.images, .videos])) {
                    Image(systemName: "paperclip")
                        .font(SwoloType.callout.weight(.semibold))
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .frame(width: 40, height: 40)
                        .background(SwoloPalette.glass)
                        .clipShape(Circle())
                }
                .onChange(of: photo) {
                    Task {
                        guard let photo,
                              let data = try? await photo.loadTransferable(type: Data.self) else { return }
                        let type = photo.supportedContentTypes.first?.preferredMIMEType ?? "image/jpeg"
                        await store.send(data: data, contentType: type)
                        self.photo = nil
                    }
                }
                TextField("Message", text: $draft, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .lineLimit(1...4)
                    .padding(.horizontal, 6)
                    .onChange(of: draft) { _, text in
                        store.noteDraft(text)
                    }
                Button {
                    let text = draft
                    let reply = replyTo?.id
                    draft = ""
                    replyTo = nil
                    Task { await store.send(text: text, replyToId: reply) }
                } label: {
                    Image(systemName: store.sending ? "clock" : "arrow.up")
                        .swoloFont(15, weight: .bold)
                        .foregroundStyle(SwoloPalette.textInverse)
                        .frame(width: 40, height: 40)
                        .background(SwoloPalette.paper)
                        .clipShape(Circle())
                }
                .disabled(
                    store.sending
                        || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                )
            }
            .padding(7)
            .background(SwoloPalette.inkElevated)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.bottom, 8)
        }
        .background(SwoloPalette.ink)
    }
}

@MainActor
private struct GroupMembersView: View {
    @ObservedObject var store: MessageStore
    let conversation: Conversation
    @Environment(\.dismiss) private var dismiss
    @State private var newMember = ""
    @State private var subject: String

    init(store: MessageStore, conversation: Conversation) {
        self.store = store
        self.conversation = conversation
        _subject = State(initialValue: conversation.title ?? "")
    }

    private var canManage: Bool {
        ["owner", "admin", "administrator"].contains(conversation.viewerRole)
    }

    var body: some View {
        NavigationStack {
            List {
                if canManage {
                    Section {
                        TextField("Group name", text: $subject)
                            .textFieldStyle(SwoloFieldStyle())
                            .listRowBackground(Color.clear)
                        Button("Save name") {
                            Task { await store.renameGroup(subject) }
                        }
                        .font(SwoloType.label)
                        .foregroundStyle(SwoloPalette.accent)
                        .disabled(subject.trimmingCharacters(in: .whitespaces).isEmpty)
                        .listRowBackground(Color.clear)
                    } header: {
                        Text("Group information").swoloEyebrow()
                    }
                }
                Section {
                    ForEach(conversation.members) { member in
                        HStack(spacing: 10) {
                            SwoloAvatar(url: nil, size: 38)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(member.displayName.isEmpty ? member.username : member.displayName)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text(member.role ?? "member")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                            Spacer(minLength: 8)
                            if canManage && member.userId != conversation.viewer {
                                if member.role == "admin" {
                                    Button("Demote") {
                                        Task { await store.setRole(member.userId, role: "member") }
                                    }
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                                } else {
                                    Button("Promote") {
                                        Task { await store.setRole(member.userId, role: "admin") }
                                    }
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.accent)
                                }
                                Button("Remove", role: .destructive) {
                                    Task { await store.removeMember(member.userId) }
                                }
                                .font(SwoloType.caption)
                            }
                        }
                        .listRowBackground(Color.clear)
                    }
                } header: {
                    Text("Members").swoloEyebrow()
                }
                if canManage {
                    Section {
                        TextField("Member ID", text: $newMember)
                            .textFieldStyle(SwoloFieldStyle())
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .listRowBackground(Color.clear)
                        HStack(spacing: 8) {
                            SwoloChip("Add directly", selected: true) {
                                if let id = UUID(uuidString: newMember) {
                                    Task { await store.addMember(id) }
                                }
                            }
                            .disabled(UUID(uuidString: newMember) == nil)
                            SwoloChip("Send invitation") {
                                if let id = UUID(uuidString: newMember) {
                                    Task { await store.invite(id) }
                                }
                            }
                            .disabled(UUID(uuidString: newMember) == nil)
                        }
                        .listRowBackground(Color.clear)
                    } header: {
                        Text("Add members").swoloEyebrow()
                    }
                }
                if let error = store.error {
                    Section {
                        SwoloNotice(error, isError: true)
                            .listRowBackground(Color.clear)
                    }
                }
            }
            .listStyle(.plain)
            .swoloPlainSurface()
            .navigationTitle("Members")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(SwoloPalette.textPrimary)
                }
            }
        }
    }
}

@MainActor
private struct MessageBubble: View {
    let message: Message
    let isMine: Bool

    var body: some View {
        HStack {
            if isMine { Spacer(minLength: 40) }
            VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
                if message.kind == "system" {
                    Text(message.body ?? "Conversation updated")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(SwoloPalette.glass)
                        .clipShape(
                            RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                        )
                        .frame(maxWidth: .infinity)
                } else {
                    if let body = message.body, !body.isEmpty {
                        Text(body)
                            .font(SwoloType.body)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(isMine ? SwoloPalette.paper : SwoloPalette.inkRaised)
                            .foregroundStyle(
                                isMine ? SwoloPalette.textInverse : SwoloPalette.textPrimary
                            )
                            .clipShape(
                                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            )
                    }
                    if !message.reactions.isEmpty {
                        Text(message.reactions.map { "\($0.reaction) \($0.count)" }.joined(separator: "  "))
                            .swoloFont(10, weight: .medium)
                            .foregroundStyle(SwoloPalette.accent)
                    }
                    ForEach(message.attachments) { attachment in
                        if let url = attachment.url {
                            if attachment.isVideo {
                                VideoPlayer(player: AVPlayer(url: url))
                                    .frame(maxWidth: 240, maxHeight: 240)
                                    .clipShape(
                                        RoundedRectangle(
                                            cornerRadius: SwoloRadius.control,
                                            style: .continuous
                                        )
                                    )
                            } else {
                                AsyncImage(url: url) { image in
                                    image.resizable().scaledToFill()
                                } placeholder: {
                                    ProgressView().tint(SwoloPalette.accent)
                                }
                                .frame(maxWidth: 220, maxHeight: 220)
                                .clipShape(
                                    RoundedRectangle(
                                        cornerRadius: SwoloRadius.control,
                                        style: .continuous
                                    )
                                )
                            }
                        }
                    }
                    if let reply = message.replyToId {
                        Label("Reply", systemImage: "arrowshape.turn.up.left")
                            .swoloFont(10, weight: .medium)
                            .foregroundStyle(SwoloPalette.textTertiary)
                            .accessibilityLabel("Reply to message \(reply.uuidString)")
                    }
                    HStack(spacing: 6) {
                        Text(message.createdAt, style: .time)
                        if message.editedAt != nil { Text("edited") }
                        if message.deletedAt != nil { Text("deleted") }
                    }
                    .swoloFont(10)
                    .foregroundStyle(SwoloPalette.textTertiary)
                }
            }
            if !isMine { Spacer(minLength: 40) }
        }
    }
}

@MainActor
private struct RequestsView: View {
    @ObservedObject var store: MessageStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                ForEach(store.requests) { request in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(request.requester?.displayName ?? "Member request")
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text(request.preview ?? "Wants to message you")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                        HStack(spacing: 8) {
                            SwoloChip("Accept", selected: true) {
                                Task { await store.accept(request) }
                            }
                            SwoloChip("Decline") {
                                Task { await store.decline(request) }
                            }
                        }
                    }
                    .padding(.vertical, 4)
                    .listRowBackground(Color.clear)
                }
            }
            .listStyle(.plain)
            .swoloPlainSurface()
            .overlay {
                if store.requests.isEmpty {
                    SwoloEmptyState(
                        "No message requests",
                        message: "New requests appear here.",
                        systemImage: "checkmark.circle"
                    )
                }
            }
            .navigationTitle("Message requests")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                Button("Done") { dismiss() }
                    .foregroundStyle(SwoloPalette.textPrimary)
            }
        }
    }
}

@MainActor
private struct NewDirectView: View {
    @ObservedObject var store: MessageStore
    @Environment(\.dismiss) private var dismiss
    @State private var memberId = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Direct message") {
                    TextField("Member ID", text: $memberId)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textFieldStyle(SwoloFieldStyle())
                    Text("Open a member profile and copy their member ID. Direct messages are only created where your messaging permissions allow it; otherwise the other member receives a message request first.")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                if let error = store.error {
                    Section {
                        SwoloNotice(error, isError: true)
                    }
                }
            }
            .swoloPlainSurface()
            .navigationTitle("New message")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Start") {
                        guard let id = UUID(uuidString: memberId) else { return }
                        Task {
                            await store.startDirect(with: id)
                            dismiss()
                        }
                    }
                    .foregroundStyle(SwoloPalette.accent)
                    .disabled(UUID(uuidString: memberId) == nil)
                }
            }
        }
    }
}

@MainActor
private struct NewGroupView: View {
    @ObservedObject var store: MessageStore
    @Environment(\.dismiss) private var dismiss
    @State private var subject = ""
    @State private var members = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Group") {
                    TextField("Subject", text: $subject)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("Member IDs, comma separated", text: $members, axis: .vertical)
                        .textInputAutocapitalization(.never)
                        .lineLimit(2...5)
                }
                Section {
                    Text("Only members you invite can read a new group's history. Administrators can add or remove members later.")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            }
            .swoloPlainSurface()
            .navigationTitle("New group")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        let ids = members.split(separator: ",").compactMap {
                            UUID(uuidString: $0.trimmingCharacters(in: .whitespaces))
                        }
                        Task {
                            await store.createGroup(subject: subject, memberIds: ids)
                            dismiss()
                        }
                    }
                    .foregroundStyle(SwoloPalette.accent)
                    .disabled(subject.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}
