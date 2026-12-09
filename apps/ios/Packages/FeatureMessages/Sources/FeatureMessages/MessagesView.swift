import AVKit
import PhotosUI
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
                if let error = store.error {
                    Section {
                        Text(error).foregroundStyle(.red)
                    }
                }
                if !store.invites.isEmpty {
                    Section("Invitations") {
                        ForEach(store.invites) { invite in
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(invite.title ?? "Group invitation").font(.headline)
                                    Text(invite.inviter?.displayName ?? "A member invited you")
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button("Accept") { Task { await store.accept(invite) } }
                                    .buttonStyle(.borderedProminent)
                                Button("Decline") { Task { await store.decline(invite) } }
                                    .buttonStyle(.bordered)
                            }
                        }
                    }
                }
                Section {
                    if store.conversations.isEmpty && !store.loading {
                        ContentUnavailableView(
                            "No conversations yet",
                            systemImage: "bubble.left.and.bubble.right",
                            description: Text("Start a private conversation or create a group from the toolbar.")
                        )
                    }
                    ForEach(store.conversations) { conversation in
                        NavigationLink {
                            MessageThreadView(store: store, conversation: conversation)
                        } label: {
                            ConversationRow(conversation: conversation)
                        }
                        .swipeActions {
                            Button(conversation.archived ? "Unarchive" : "Archive") {
                                Task { await store.archive(conversation, archived: !conversation.archived) }
                            }
                            Button(conversation.mutedUntil == nil ? "Mute" : "Unmute") {
                                Task { await store.mute(conversation, muted: conversation.mutedUntil == nil) }
                            }
                        }
                    }
                }
                if !store.archivedConversations.isEmpty {
                    Section("Archived") {
                        ForEach(store.archivedConversations) { conversation in
                            NavigationLink {
                                MessageThreadView(store: store, conversation: conversation)
                            } label: {
                                ConversationRow(conversation: conversation)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Messages")
            .refreshable { await store.load() }
            .task { await store.load() }
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        showRequests = true
                    } label: {
                        Label("Requests", systemImage: "person.crop.circle.badge.questionmark")
                    }
                    Button {
                        showNewDirect = true
                    } label: {
                        Label("New message", systemImage: "square.and.pencil")
                    }
                    Button {
                        showNewGroup = true
                    } label: {
                        Label("New group", systemImage: "plus")
                    }
                }
            }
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
}

@MainActor
private struct ConversationRow: View {
    let conversation: Conversation

    var body: some View {
        HStack(spacing: 12) {
            AsyncImage(url: conversation.avatarUrl) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                Circle().fill(.quaternary)
                    .overlay(Image(systemName: conversation.isGroup ? "person.3.fill" : "person.fill"))
            }
            .frame(width: 44, height: 44)
            .clipShape(Circle())
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text(conversation.displayTitle).font(.headline).lineLimit(1)
                    if conversation.mutedUntil != nil {
                        Image(systemName: "bell.slash.fill").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Text(conversation.updatedAt, style: .relative).font(.caption2).foregroundStyle(.secondary)
                }
                Text(conversation.lastMessagePreview ?? "No messages yet")
                    .font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            }
            if conversation.unreadCount > 0 {
                Text("\(conversation.unreadCount)")
                    .font(.caption.bold())
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(.tint, in: Capsule())
                    .foregroundStyle(.white)
            }
        }
        .padding(.vertical, 2)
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
                        .frame(maxWidth: .infinity)
                    }
                    ForEach(store.messages) { message in
                        MessageBubble(message: message, isMine: message.sender?.userId == conversation.viewer)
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
                .padding()
            }
            .onChange(of: store.messages.count) {
                if let last = store.messages.last {
                    withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 6) {
                if let replyTo {
                    HStack {
                        Text("Replying to \(replyTo.sender?.displayName ?? "message")")
                            .font(.caption).foregroundStyle(.secondary)
                        Spacer()
                        Button("Cancel") { self.replyTo = nil }
                    }
                    .padding(.horizontal)
                }
                HStack(spacing: 8) {
                    PhotosPicker(selection: $photo, matching: .any(of: [.images, .videos])) {
                        Image(systemName: "paperclip")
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
                        .textFieldStyle(.roundedBorder)
                        .lineLimit(1...4)
                    Button {
                        let text = draft
                        let reply = replyTo?.id
                        draft = ""
                        replyTo = nil
                        Task { await store.send(text: text, replyToId: reply) }
                    } label: {
                        Image(systemName: store.sending ? "clock" : "arrow.up.circle.fill")
                    }
                    .disabled(store.sending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding(.horizontal)
                .padding(.vertical, 6)
                .background(.bar)
            }
        }
        .navigationTitle(conversation.displayTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if conversation.isGroup {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Members") { showMembers = true }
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
                    Section("Group information") {
                        TextField("Group name", text: $subject)
                        Button("Save name") {
                            Task { await store.renameGroup(subject) }
                        }
                        .disabled(subject.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
                Section("Members") {
                    ForEach(conversation.members) { member in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(member.displayName.isEmpty ? member.username : member.displayName)
                                Text(member.role ?? "member").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if canManage && member.userId != conversation.viewer {
                                if member.role == "admin" {
                                    Button("Demote") {
                                        Task { await store.setRole(member.userId, role: "member") }
                                    }
                                    .buttonStyle(.borderless)
                                } else {
                                    Button("Promote") {
                                        Task { await store.setRole(member.userId, role: "admin") }
                                    }
                                    .buttonStyle(.borderless)
                                }
                                Button("Remove", role: .destructive) {
                                    Task { await store.removeMember(member.userId) }
                                }
                                .buttonStyle(.borderless)
                            }
                        }
                    }
                }
                if canManage {
                    Section("Add members") {
                        TextField("Member ID", text: $newMember)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Add directly") {
                            if let id = UUID(uuidString: newMember) {
                                Task { await store.addMember(id) }
                            }
                        }
                        .disabled(UUID(uuidString: newMember) == nil)
                        Button("Send invitation") {
                            if let id = UUID(uuidString: newMember) {
                                Task { await store.invite(id) }
                            }
                        }
                        .disabled(UUID(uuidString: newMember) == nil)
                    }
                }
                if let error = store.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Members")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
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
                        .font(.caption).foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                } else {
                    if let body = message.body, !body.isEmpty {
                        Text(body)
                            .padding(10)
                            .background(isMine ? Color.accentColor : Color(.secondarySystemBackground))
                            .foregroundStyle(isMine ? .white : .primary)
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                    }
                    if !message.reactions.isEmpty {
                        Text(message.reactions.map { "\($0.reaction) \($0.count)" }.joined(separator: "  "))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(message.attachments) { attachment in
                        if let url = attachment.url {
                            if attachment.isVideo {
                                VideoPlayer(player: AVPlayer(url: url))
                                    .frame(maxWidth: 240, maxHeight: 240)
                                    .clipShape(RoundedRectangle(cornerRadius: 12))
                            } else {
                                AsyncImage(url: url) { image in
                                    image.resizable().scaledToFill()
                                } placeholder: {
                                    ProgressView()
                                }
                                .frame(maxWidth: 220, maxHeight: 220)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }
                    if let reply = message.replyToId {
                        Label("Reply", systemImage: "arrowshape.turn.up.left")
                            .font(.caption2).foregroundStyle(.secondary)
                            .accessibilityLabel("Reply to message \(reply.uuidString)")
                    }
                    HStack(spacing: 6) {
                        Text(message.createdAt, style: .time)
                        if message.editedAt != nil { Text("edited") }
                        if message.deletedAt != nil { Text("deleted") }
                    }
                    .font(.caption2).foregroundStyle(.secondary)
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
            List(store.requests) { request in
                VStack(alignment: .leading, spacing: 6) {
                    Text(request.requester?.displayName ?? "Member request").font(.headline)
                    Text(request.preview ?? "Wants to message you").foregroundStyle(.secondary)
                    HStack {
                        Button("Accept") { Task { await store.accept(request) } }
                            .buttonStyle(.borderedProminent)
                        Button("Decline") { Task { await store.decline(request) } }
                            .buttonStyle(.bordered)
                    }
                }
            }
            .overlay {
                if store.requests.isEmpty {
                    ContentUnavailableView("No message requests", systemImage: "checkmark.circle")
                }
            }
            .navigationTitle("Message requests")
            .toolbar { Button("Done") { dismiss() } }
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
                    Text("Open a member profile and copy their member ID. Direct messages are only created where your messaging permissions allow it; otherwise the other member receives a message request first.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if let error = store.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("New message")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Start") {
                        guard let id = UUID(uuidString: memberId) else { return }
                        Task {
                            await store.startDirect(with: id)
                            dismiss()
                        }
                    }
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
                    TextField("Member IDs, comma separated", text: $members, axis: .vertical)
                        .textInputAutocapitalization(.never)
                }
                Section {
                    Text("Only members you invite can read a new group's history. Administrators can add or remove members later.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("New group")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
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
                    .disabled(subject.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}
