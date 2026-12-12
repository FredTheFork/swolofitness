import SwiftUI
import SwoloUI

/// Legal and support destinations come from the server. A document without a
/// published URL is shown as not yet available instead of linking to a
/// placeholder page.
struct LegalView: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var directory = LegalDirectory.shared

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(
                        "These documents apply to every SWOLO account. They open in " +
                            "your browser so the current version is always shown."
                    )
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                    switch directory.state {
                    case .idle, .loading:
                        SwoloLoading()
                    case .failed(let message):
                        VStack(alignment: .leading, spacing: 10) {
                            SwoloNotice(message, isError: true)
                            SwoloChip("Try again", systemImage: "arrow.clockwise", selected: true) {
                                Task { await directory.load(force: true) }
                            }
                        }
                    case .loaded:
                        loadedBody
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Legal and support")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .task { await directory.load() }
        }
    }

    @ViewBuilder
    private var loadedBody: some View {
        ForEach(directory.links) { link in
            Link(destination: link.url) {
                SwoloCard {
                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(link.title)
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text(link.detail)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "arrow.up.right")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                }
            }
            .buttonStyle(.plain)
        }

        if let email = directory.supportEmail,
           let url = URL(string: "mailto:\(email)") {
            Link(destination: url) {
                SwoloCard {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Email support")
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text(email)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.accent)
                    }
                }
            }
            .buttonStyle(.plain)
        }

        if !directory.unpublished.isEmpty {
            SwoloCard {
                Text("Not yet published")
                    .font(SwoloType.label)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Text(
                    "These pages are not live yet, so the app does not link to them: " +
                        directory.unpublished.joined(separator: ", ") + ". " +
                        "They appear automatically when the operator publishes them."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            }
        }

        if directory.links.isEmpty && directory.unpublished.isEmpty {
            SwoloEmptyState(
                "Nothing to show yet",
                message: "The operator has not published the legal pages for this build.",
                systemImage: "doc.text"
            )
        }
    }
}
