import SwiftUI

// MARK: - Structure

/// A scrolling page with the editorial masthead: mono eyebrow, serif display
/// title, hairline rule, then content.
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
            VStack(alignment: .leading, spacing: 18) {
                SwoloHeader(title, eyebrow: eyebrow) {
                    if let trailing {
                        trailing
                    }
                }
                content
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 10)
        }
        .swoloCanvas()
    }
}

/// The page masthead on its own, for screens that keep their own scroll container.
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
        VStack(alignment: .leading, spacing: 8) {
            if let eyebrow {
                Text(eyebrow).swoloMeta()
            }
            HStack(alignment: .center) {
                Text(title)
                    .swoloDisplay(38)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 12)
                trailing
            }
            Rectangle()
                .fill(SwoloPalette.hairline)
                .frame(height: 1)
                .padding(.top, 6)
        }
    }
}

public extension SwoloHeader where Trailing == EmptyView {
    init(_ title: String, eyebrow: String? = nil) {
        self.init(title, eyebrow: eyebrow) { EmptyView() }
    }
}

/// Flat panel with a hairline stroke. No shadow, no glow.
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

/// Section label set in mono caps, with an optional text action. This is the
/// "The method" / "Programme" voice of the reference.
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
        HStack(alignment: .center) {
            Text(title)
                .swoloMeta()
                .foregroundStyle(SwoloPalette.textSecondary)
            Rectangle()
                .fill(SwoloPalette.hairline)
                .frame(height: 1)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 10)
            if let actionTitle {
                Button(actionTitle) { action?() }
                    .font(SwoloType.label)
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
            HStack(spacing: 7) {
                if busy {
                    ProgressView().tint(SwoloPalette.textInverse)
                }
                Text(title)
                    .swoloFont(13, weight: .semibold)
                if let systemImage, !busy {
                    Image(systemName: systemImage).swoloFont(12, weight: .semibold)
                }
            }
            .foregroundStyle(SwoloPalette.textInverse)
            .frame(maxWidth: .infinity)
            .frame(height: SwoloMetrics.controlHeight)
            .background(SwoloPalette.paper)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
        }
        .buttonStyle(SwoloPressButtonStyle(pressed: SwoloPalette.paperMuted))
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
            HStack(spacing: 7) {
                if let systemImage {
                    Image(systemName: systemImage).swoloFont(12, weight: .semibold)
                }
                Text(title).swoloFont(13, weight: .semibold)
            }
            .foregroundStyle(SwoloPalette.textPrimary)
            .frame(maxWidth: .infinity)
            .frame(height: SwoloMetrics.controlHeight)
            .background(Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
            )
        }
        .buttonStyle(SwoloPressButtonStyle(pressed: SwoloPalette.inkRaised))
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
                .swoloFont(17, weight: .regular)
                .foregroundStyle(SwoloPalette.textPrimary)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(SwoloPressButtonStyle(pressed: SwoloPalette.glass))
        .accessibilityLabel(label)
    }
}

/// Monospaced tag. Selection inverts to paper, as the reference filter rows do.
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
        HStack(spacing: 5) {
            if let systemImage {
                Image(systemName: systemImage).swoloFont(9, weight: .semibold)
            }
            Text(title)
                .swoloFont(10, weight: .medium, design: .monospaced, relativeTo: .caption)
                .textCase(.uppercase)
                .tracking(0.9)
        }
        .foregroundStyle(selected ? SwoloPalette.textInverse : SwoloPalette.textSecondary)
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(selected ? SwoloPalette.paper : Color.clear)
        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                .stroke(selected ? Color.clear : SwoloPalette.hairlineStrong, lineWidth: 1)
        )
    }
}

/// Flat input surface. Placeholder text carries the field name.
public struct SwoloFieldStyle: TextFieldStyle {
    public init() {}

    public func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textPrimary)
            .padding(.horizontal, 14)
            .frame(height: 46)
            .background(SwoloPalette.inkRaised)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
    }
}

/// Pressed feedback that fits the flat surfaces: a tone change, no scale bounce.
private struct SwoloPressButtonStyle: ButtonStyle {
    let pressed: Color

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? pressed : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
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
        VStack(alignment: .leading, spacing: 3) {
            Text(value)
                .font(SwoloType.numeral)
                .foregroundStyle(inverse ? SwoloPalette.textInverse : SwoloPalette.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(label)
                .font(SwoloType.meta)
                .textCase(.uppercase)
                .tracking(0.9)
                .foregroundStyle(
                    inverse ? SwoloPalette.textInverse.opacity(0.6) : SwoloPalette.textTertiary
                )
                .lineLimit(1)
                .minimumScaleFactor(0.7)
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
                        .swoloFont(size * 0.34, weight: .regular)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(SwoloPalette.hairlineStrong, lineWidth: 1))
    }
}

/// The reference avatar: a hairline tan ring around the portrait, or a serif
/// initial when the member has no photo. The ring is the only decoration.
public struct SwoloCrestAvatar: View {
    private let url: URL?
    private let name: String
    private let size: CGFloat

    public init(url: URL?, name: String, size: CGFloat = 96) {
        self.url = url
        self.name = name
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
                    Text(initial)
                        .font(.system(size: size * 0.44, design: .serif))
                        .foregroundStyle(SwoloPalette.textPrimary)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(SwoloPalette.tan.opacity(0.6), lineWidth: 1))
        .padding(4)
        .overlay(Circle().stroke(SwoloPalette.hairline, lineWidth: 1))
    }

    private var initial: String {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.first.map { String($0).uppercased() } ?? "S"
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
                .fill(isError ? SwoloPalette.danger : SwoloPalette.tan)
                .frame(width: 5, height: 5)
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
                .swoloFont(20, weight: .light)
                .foregroundStyle(SwoloPalette.textTertiary)
            Text(title)
                .swoloDisplay(28)
                .foregroundStyle(SwoloPalette.textPrimary)
            Text(message)
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 30)
    }
}

public struct SwoloLoading: View {
    public init() {}

    public var body: some View {
        ProgressView()
            .tint(SwoloPalette.tan)
            .frame(maxWidth: .infinity, minHeight: 88)
    }
}

// MARK: - Editorial print tiles

/// Paper tones taken from the reference grid. The wine tile is the one place
/// the design allows a saturated colour.
public enum SwoloPosterTone {
    case ink
    case tan
    case paper
    case wine

    var background: Color {
        switch self {
        case .ink: return Color(hex: 0x0D0D0E)
        case .tan: return SwoloPalette.tan
        case .paper: return SwoloPalette.paper
        case .wine: return SwoloPalette.wine
        }
    }

    var foreground: Color {
        switch self {
        case .ink: return Color(hex: 0xEFEDE6)
        case .tan: return SwoloPalette.tanInk
        case .paper: return SwoloPalette.textInverse
        case .wine: return Color(hex: 0xF0E5DC)
        }
    }

    var meta: Color {
        switch self {
        case .ink: return Color(hex: 0x85848A)
        case .tan: return Color(hex: 0x4C4436)
        case .paper: return Color(hex: 0x6A6458)
        case .wine: return Color(hex: 0xC9A49C)
        }
    }
}

/// A print tile: mono eyebrow, serif line, mono footnote, optional numeral.
/// Screens use it for real counts and statements, never for placeholder data.
public struct SwoloPosterTile: View {
    private let tone: SwoloPosterTone
    private let eyebrow: String?
    private let title: String
    private let footnote: String?
    private let metric: String?
    private let unit: String?

    public init(
        tone: SwoloPosterTone = .ink,
        eyebrow: String? = nil,
        title: String,
        footnote: String? = nil,
        metric: String? = nil,
        unit: String? = nil
    ) {
        self.tone = tone
        self.eyebrow = eyebrow
        self.title = title
        self.footnote = footnote
        self.metric = metric
        self.unit = unit
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let eyebrow {
                Text(eyebrow)
                    .font(SwoloType.meta)
                    .textCase(.uppercase)
                    .tracking(1.1)
                    .foregroundStyle(tone.meta)
            }
            Spacer(minLength: 6)
            if let metric {
                HStack(alignment: .lastTextBaseline, spacing: 3) {
                    Text(metric)
                        .swoloFont(30, weight: .bold, relativeTo: .title)
                        .tracking(-1.4)
                        .monospacedDigit()
                    if let unit {
                        Text(unit)
                            .font(SwoloType.meta)
                            .textCase(.uppercase)
                            .tracking(0.9)
                            .foregroundStyle(tone.meta)
                    }
                }
                .foregroundStyle(tone.foreground)
            }
            if !title.isEmpty {
                Text(title)
                    .font(.system(.title3, design: .serif))
                    .foregroundStyle(tone.foreground)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 6)
            if let footnote {
                Text(footnote)
                    .font(SwoloType.meta)
                    .textCase(.uppercase)
                    .tracking(0.9)
                    .foregroundStyle(tone.meta)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(tone.background)
    }
}

// MARK: - Navigation

/// The fixed bottom bar: five icon targets on the canvas, separated by one
/// hairline. The middle target sits in a small outlined square, as the
/// reference's create control does.
public struct SwoloTabBar: View {
    private let items: [(title: String, systemImage: String)]
    @Binding private var selection: Int
    private let emphasizedIndex: Int

    public init(
        items: [(title: String, systemImage: String)],
        selection: Binding<Int>,
        emphasizedIndex: Int = 2
    ) {
        self.items = items
        self._selection = selection
        self.emphasizedIndex = emphasizedIndex
    }

    public var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                itemView(index: index, item: item)
            }
        }
        .padding(.horizontal, 8)
        .padding(.top, 6)
        .padding(.bottom, 6)
        .background(SwoloPalette.ink.opacity(0.97))
        .overlay(alignment: .top) {
            Rectangle().fill(SwoloPalette.hairline).frame(height: 1)
        }
    }

    private func itemView(index: Int, item: (title: String, systemImage: String)) -> some View {
        let active = index == selection
        let emphasized = index == emphasizedIndex
        return Button {
            selection = index
        } label: {
            Image(systemName: item.systemImage)
                .swoloFont(emphasized ? 17 : 19, weight: active ? .semibold : .regular)
                .foregroundStyle(active ? SwoloPalette.textPrimary : SwoloPalette.textTertiary)
                .frame(maxWidth: .infinity)
                .frame(height: 46)
                .background {
                    if emphasized {
                        RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                            .frame(width: 36, height: 36)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.title)
        .accessibilityAddTraits(active ? [.isSelected] : [])
    }
}

/// A settings destination: label, optional value, chevron. Hairline separators
/// are supplied by the parent, as in the reference account list.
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
                        .swoloFont(13, weight: .regular)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .frame(width: 20)
                }
                VStack(alignment: .leading, spacing: 3) {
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
                        .font(SwoloType.meta)
                        .textCase(.uppercase)
                        .tracking(0.8)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
                Text("›")
                    .font(SwoloType.body)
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
