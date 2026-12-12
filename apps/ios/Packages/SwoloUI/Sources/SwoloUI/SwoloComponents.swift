import SwiftUI

// MARK: - Structure

/// A scrolling page with the reference header: eyebrow, compressed display title
/// and optional trailing controls.
public struct SwoloScreen<Content: View>: View {
    private let title: String
    private let eyebrow: String?
    private let trailing: AnyView?
    private let content: Content

    public init(
        _ title: String,
        eyebrow: String? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.title = title
        self.eyebrow = eyebrow
        self.trailing = nil
        self.content = content()
    }

    public init<Trailing: View>(
        _ title: String,
        eyebrow: String? = nil,
        @ViewBuilder trailing: () -> Trailing,
        @ViewBuilder content: () -> Content
    ) {
        self.title = title
        self.eyebrow = eyebrow
        self.trailing = AnyView(trailing())
        self.content = content()
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SwoloHeader(title, eyebrow: eyebrow) {
                    if let trailing {
                        trailing
                    }
                }
                content
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 8)
        }
        .swoloCanvas()
    }
}

/// The page heading on its own, for screens that keep their own scroll container.
public struct SwoloHeader<Trailing: View>: View {
    private let title: String
    private let eyebrow: String?
    private let trailing: Trailing

    public init(_ title: String, eyebrow: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.title = title
        self.eyebrow = eyebrow
        self.trailing = trailing()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let eyebrow {
                Text(eyebrow).swoloEyebrow()
            }
            HStack(alignment: .firstTextBaseline) {
                Text(title)
                    .swoloDisplay(38)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 12)
                trailing
            }
        }
    }
}

public extension SwoloHeader where Trailing == EmptyView {
    init(_ title: String, eyebrow: String? = nil) {
        self.init(title, eyebrow: eyebrow) { EmptyView() }
    }
}

/// Rounded dark card with a hairline stroke.
public struct SwoloCard<Content: View>: View {
    private let padding: CGFloat
    private let content: Content

    public init(padding: CGFloat = SwoloMetrics.cardPadding, @ViewBuilder content: () -> Content) {
        self.padding = padding
        self.content = content()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(padding)
        .background(SwoloPalette.inkElevated)
        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                .stroke(SwoloPalette.hairline, lineWidth: 1)
        )
    }
}

/// Section heading with an optional trailing text action, as in "Activities for
/// Beginners / Explore all".
public struct SwoloSectionHeader: View {
    private let title: String
    private let actionTitle: String?
    private let action: (() -> Void)?

    public init(_ title: String, actionTitle: String? = nil, action: (() -> Void)? = nil) {
        self.title = title
        self.actionTitle = actionTitle
        self.action = action
    }

    public var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(SwoloType.title)
                .foregroundStyle(SwoloPalette.textPrimary)
            Spacer(minLength: 8)
            if let actionTitle {
                Button(actionTitle) { action?() }
                    .font(SwoloType.callout)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
        }
    }
}

// MARK: - Controls

public struct SwoloPrimaryButton: View {
    private let title: String
    private let systemImage: String?
    private let busy: Bool
    private let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    public init(
        _ title: String,
        systemImage: String? = nil,
        busy: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.busy = busy
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy {
                    ProgressView().tint(SwoloPalette.textInverse)
                }
                Text(title)
                    .swoloFont(16, weight: .semibold)
                if let systemImage, !busy {
                    Image(systemName: systemImage).swoloFont(14, weight: .bold)
                }
            }
            .foregroundStyle(SwoloPalette.textInverse)
            .frame(maxWidth: .infinity)
            .frame(height: SwoloMetrics.controlHeight)
            .background(SwoloPalette.paper)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .opacity(isEnabled ? 1 : 0.4)
    }
}

public struct SwoloSecondaryButton: View {
    private let title: String
    private let systemImage: String?
    private let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    public init(_ title: String, systemImage: String? = nil, action: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let systemImage {
                    Image(systemName: systemImage).swoloFont(14, weight: .semibold)
                }
                Text(title).swoloFont(16, weight: .semibold)
            }
            .foregroundStyle(SwoloPalette.textPrimary)
            .frame(maxWidth: .infinity)
            .frame(height: SwoloMetrics.controlHeight)
            .background(SwoloPalette.glass)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(SwoloPalette.hairline, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .opacity(isEnabled ? 1 : 0.4)
    }
}

public struct SwoloIconButton: View {
    private let systemImage: String
    private let label: String
    private let action: () -> Void

    public init(_ systemImage: String, label: String, action: @escaping () -> Void) {
        self.systemImage = systemImage
        self.label = label
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .swoloFont(16, weight: .semibold)
                .foregroundStyle(SwoloPalette.textPrimary)
                .frame(width: 44, height: 44)
                .background(SwoloPalette.glass)
                .clipShape(Circle())
                .overlay(Circle().stroke(SwoloPalette.hairline, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Tag or filter chip. Selection inverts to the paper surface, as in the
/// reference filter rows.
public struct SwoloChip: View {
    private let title: String
    private let systemImage: String?
    private let selected: Bool
    private let action: (() -> Void)?

    public init(
        _ title: String,
        systemImage: String? = nil,
        selected: Bool = false,
        action: (() -> Void)? = nil
    ) {
        self.title = title
        self.systemImage = systemImage
        self.selected = selected
        self.action = action
    }

    public var body: some View {
        Group {
            if let action {
                Button(action: action, label: { label })
                    .buttonStyle(.plain)
            } else {
                label
            }
        }
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    private var label: some View {
        HStack(spacing: 6) {
            if let systemImage {
                Image(systemName: systemImage).swoloFont(11, weight: .semibold)
            }
            Text(title).font(SwoloType.callout)
        }
        .foregroundStyle(selected ? SwoloPalette.textInverse : SwoloPalette.textSecondary)
        .padding(.horizontal, 14)
        .padding(.vertical, 9)
        .background(selected ? SwoloPalette.paper : SwoloPalette.glass)
        .clipShape(Capsule())
        .overlay(
            Capsule().stroke(selected ? Color.clear : SwoloPalette.hairline, lineWidth: 1)
        )
    }
}

/// Dark input surface. Placeholder text carries the field name, so the existing
/// call sites keep their labels without extra layout.
public struct SwoloFieldStyle: TextFieldStyle {
    public init() {}

    public func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textPrimary)
            .padding(.horizontal, 16)
            .frame(height: 52)
            .background(SwoloPalette.inkRaised)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
    }
}

// MARK: - Data display

public struct SwoloStat: View {
    private let value: String
    private let label: String
    private let inverse: Bool

    public init(value: String, label: String, inverse: Bool = false) {
        self.value = value
        self.label = label
        self.inverse = inverse
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(SwoloType.numeral)
                .foregroundStyle(inverse ? SwoloPalette.textInverse : SwoloPalette.textPrimary)
                .minimumScaleFactor(0.6)
                .lineLimit(1)
            Text(label)
                .font(SwoloType.caption)
                .foregroundStyle(inverse ? SwoloPalette.textInverse.opacity(0.6) : SwoloPalette.textSecondary)
        }
    }
}

public struct SwoloAvatar: View {
    private let url: URL?
    private let size: CGFloat

    public init(url: URL?, size: CGFloat = 44) {
        self.url = url
        self.size = size
    }

    public var body: some View {
        AsyncImage(url: url) { phase in
            switch phase {
            case .success(let image):
                image.resizable().scaledToFill()
            default:
                ZStack {
                    Circle().fill(SwoloPalette.inkRaised)
                    Image(systemName: "person.fill")
                        .swoloFont(size * 0.36, weight: .medium)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(SwoloPalette.hairline, lineWidth: 1))
    }
}

public struct SwoloNotice: View {
    private let text: String
    private let isError: Bool

    public init(_ text: String, isError: Bool = false) {
        self.text = text
        self.isError = isError
    }

    public var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Circle()
                .fill(isError ? SwoloPalette.danger : SwoloPalette.accent)
                .frame(width: 6, height: 6)
                .padding(.top, 6)
            Text(text)
                .font(SwoloType.caption)
                .foregroundStyle(isError ? SwoloPalette.danger : SwoloPalette.textSecondary)
            Spacer(minLength: 0)
        }
    }
}

public struct SwoloEmptyState: View {
    private let title: String
    private let message: String
    private let systemImage: String

    public init(_ title: String, message: String, systemImage: String = "sparkles") {
        self.title = title
        self.message = message
        self.systemImage = systemImage
    }

    public var body: some View {
        VStack(spacing: 10) {
            Image(systemName: systemImage)
                .swoloFont(22, weight: .medium)
                .foregroundStyle(SwoloPalette.textTertiary)
            Text(title)
                .font(SwoloType.headline)
                .foregroundStyle(SwoloPalette.textPrimary)
            Text(message)
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

public struct SwoloLoading: View {
    public init() {}

    public var body: some View {
        ProgressView()
            .tint(SwoloPalette.accent)
            .frame(maxWidth: .infinity, minHeight: 88)
    }
}

// MARK: - Navigation

/// The reference navigation: one floating capsule with five icon-only
/// destinations. The active destination sits on a raised tile.
public struct SwoloTabBar: View {
    private let items: [(title: String, systemImage: String)]
    @Binding private var selection: Int

    public init(
        items: [(title: String, systemImage: String)],
        selection: Binding<Int>
    ) {
        self.items = items
        self._selection = selection
    }

    public var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                itemView(index: index, item: item)
            }
        }
        .padding(6)
        .background(SwoloPalette.inkElevated, in: Capsule())
        .overlay(Capsule().stroke(SwoloPalette.hairline, lineWidth: 1))
        .padding(.horizontal, 40)
        .padding(.bottom, 4)
        .animation(.easeOut(duration: 0.2), value: selection)
    }

    private func itemView(index: Int, item: (title: String, systemImage: String)) -> some View {
        let active = index == selection
        return Button {
            selection = index
        } label: {
            Image(systemName: item.systemImage)
                .swoloFont(19, weight: active ? .semibold : .medium)
                .foregroundStyle(active ? SwoloPalette.textPrimary : SwoloPalette.textTertiary)
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(active ? SwoloPalette.inkRaised : Color.clear)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.title)
        .accessibilityAddTraits(active ? [.isSelected] : [])
    }
}

/// A settings destination: label, optional value, chevron.
public struct SwoloListRow: View {
    private let title: String
    private let value: String?
    private let caption: String?
    private let systemImage: String?
    private let action: () -> Void

    public init(
        _ title: String,
        value: String? = nil,
        caption: String? = nil,
        systemImage: String? = nil,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.value = value
        self.caption = caption
        self.systemImage = systemImage
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .swoloFont(15, weight: .medium)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .frame(width: 22)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    if let caption {
                        Text(caption)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                if let value {
                    Text(value)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
                Image(systemName: "chevron.right")
                    .swoloFont(12, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

public struct SwoloDivider: View {
    public init() {}

    public var body: some View {
        Rectangle()
            .fill(SwoloPalette.hairline)
            .frame(height: 1)
    }
}
