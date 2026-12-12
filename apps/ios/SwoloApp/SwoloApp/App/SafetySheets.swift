import SwiftUI
import SwoloUI

// MARK: - Report

/// A report always names the object the person tapped. There is no free-text
/// UUID field anywhere in the app.
struct ReportTarget: Identifiable, Hashable {
    let targetType: String
    let targetId: String
    let label: String

    var id: String { "\(targetType):\(targetId)" }
}

struct ReasonOption: Identifiable {
    let id: String
    let label: String
}

@MainActor
final class ReportModel: ObservableObject {
    let target: ReportTarget
    @Published var reason = "harassment"
    @Published var detail = ""
    @Published var busy = false
    @Published var errorMessage: String?
    @Published var submitted = false

    let reasons: [ReasonOption] = [
        ReasonOption(id: "harassment", label: "Harassment or bullying"),
        ReasonOption(id: "hate_speech", label: "Hate speech"),
        ReasonOption(id: "threats", label: "Threats or violence"),
        ReasonOption(id: "spam", label: "Spam or a scam"),
        ReasonOption(id: "impersonation", label: "Impersonation"),
        ReasonOption(id: "sexual_content", label: "Sexual content"),
        ReasonOption(id: "non_consensual_imagery", label: "Shared without consent"),
        ReasonOption(id: "dangerous_meetup", label: "Unsafe meet-up"),
        ReasonOption(id: "illegal_content", label: "Illegal content"),
        ReasonOption(id: "intellectual_property", label: "Intellectual property"),
        ReasonOption(id: "other", label: "Something else")
    ]

    private let account: AccountAPIClient

    init(target: ReportTarget, account: AccountAPIClient) {
        self.target = target
        self.account = account
    }

    func submit() async {
        busy = true
        errorMessage = nil
        do {
            _ = try await account.report(
                ReportPatch(
                    targetType: target.targetType,
                    targetId: target.targetId,
                    reason: reason,
                    detail: detail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        ? nil
                        : detail
                )
            )
            submitted = true
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }
}

struct ReportSheet: View {
    @StateObject private var model: ReportModel
    @Environment(\.dismiss) private var dismiss

    init(target: ReportTarget, account: AccountAPIClient) {
        _model = StateObject(wrappedValue: ReportModel(target: target, account: account))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if model.submitted {
                        SwoloCard {
                            Text("Report received")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text(
                                "Our safety team reviews reports against the community " +
                                    "guidelines. You can track this from the safety centre."
                            )
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        }
                    } else {
                        if !model.target.label.isEmpty {
                            Text(model.target.label)
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        SwoloCard {
                            SwoloSectionHeader("Why are you reporting this?")
                            ForEach(model.reasons) { option in
                                Button {
                                    model.reason = option.id
                                } label: {
                                    HStack(spacing: 10) {
                                        Image(
                                            systemName: model.reason == option.id
                                                ? "largecircle.fill.circle"
                                                : "circle"
                                        )
                                        .foregroundStyle(
                                            model.reason == option.id
                                                ? SwoloPalette.accent
                                                : SwoloPalette.textTertiary
                                        )
                                        Text(option.label)
                                            .font(SwoloType.body)
                                            .foregroundStyle(SwoloPalette.textPrimary)
                                        Spacer(minLength: 0)
                                    }
                                    .padding(.vertical, 4)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        TextField(
                            "Add anything else that helps (optional)",
                            text: $model.detail,
                            axis: .vertical
                        )
                        .lineLimit(3...6)
                        .font(SwoloType.body)
                        .padding(16)
                        .background(SwoloPalette.inkRaised)
                        .clipShape(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                        )
                        if let error = model.errorMessage {
                            SwoloNotice(error, isError: true)
                        }
                        SwoloPrimaryButton("Submit report", busy: model.busy) {
                            Task { await model.submit() }
                        }
                        .disabled(model.busy)
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Report")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

// MARK: - Member profile

@MainActor
final class MemberProfileModel: ObservableObject {
    @Published var profile: ProfileDTO?
    @Published var loading = true
    @Published var busy = false
    @Published var errorMessage: String?
    @Published var notice: String?

    private let account: AccountAPIClient
    private let username: String

    init(username: String, account: AccountAPIClient) {
        self.username = username
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            profile = try await account.profile(username: username)
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    func follow() async {
        guard let raw = profile?.userId, let userId = UUID(uuidString: raw) else { return }
        busy = true
        do {
            try await account.follow(userId)
            notice = "Follow request sent."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func block() async {
        guard let raw = profile?.userId, let userId = UUID(uuidString: raw) else { return }
        busy = true
        do {
            try await account.block(userId)
            notice = "This member is blocked. You can undo this in the safety centre."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }
}

struct MemberProfileSheet: View {
    let username: String
    @ObservedObject var session: SessionModel
    @Environment(\.dismiss) private var dismiss
    @StateObject private var model: MemberProfileModel
    @State private var reportTarget: ReportTarget?

    init(username: String, session: SessionModel) {
        self.username = username
        self.session = session
        _model = StateObject(
            wrappedValue: MemberProfileModel(username: username, account: session.account)
        )
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if model.loading {
                        SwoloLoading()
                    } else if let profile = model.profile {
                        SwoloCard {
                            HStack(spacing: 14) {
                                SwoloAvatar(
                                    url: profile.avatarUrl.flatMap(URL.init(string:)),
                                    size: 64
                                )
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(profile.displayName)
                                        .font(SwoloType.title)
                                        .foregroundStyle(SwoloPalette.textPrimary)
                                    Text("@\(profile.username ?? username)")
                                        .font(SwoloType.caption)
                                        .foregroundStyle(SwoloPalette.textSecondary)
                                }
                                Spacer(minLength: 0)
                            }
                            if let bio = profile.bio, !bio.isEmpty {
                                Text(bio)
                                    .font(SwoloType.body)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            if let place = placeText(city: profile.city, region: profile.region) {
                                Text(place)
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textTertiary)
                            }
                        }
                        if let sections = profile.sections {
                            SwoloCard {
                                HStack {
                                    SwoloStat(value: "\(sections.posts)", label: "Posts")
                                    Spacer()
                                    SwoloStat(value: "\(sections.connections)", label: "Connections")
                                    Spacer()
                                    SwoloStat(value: "\(sections.clubs)", label: "Clubs")
                                }
                            }
                        }
                        SwoloPrimaryButton("Follow") {
                            Task { await model.follow() }
                        }
                        .disabled(model.busy)
                        SwoloSecondaryButton("Report this profile", systemImage: "flag") {
                            if let userId = profile.userId {
                                reportTarget = ReportTarget(
                                    targetType: "user",
                                    targetId: userId,
                                    label: "Profile: \(profile.displayName)"
                                )
                            }
                        }
                        .disabled(profile.userId == nil)
                        Button {
                            Task { await model.block() }
                        } label: {
                            Text("Block this member")
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.danger)
                        }
                        .disabled(model.busy || profile.userId == nil)
                    } else if let error = model.errorMessage {
                        SwoloCard {
                            Text("Profile unavailable")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text(error)
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    if let notice = model.notice {
                        SwoloNotice(notice)
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Member")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
        .task { await model.load() }
        .sheet(item: $reportTarget) { target in
            ReportSheet(target: target, account: session.account)
        }
    }
}

private func placeText(city: String?, region: String?) -> String? {
    let parts = [city, region].compactMap { $0 }.filter { !$0.isEmpty }
    return parts.isEmpty ? nil : parts.joined(separator: ", ")
}
