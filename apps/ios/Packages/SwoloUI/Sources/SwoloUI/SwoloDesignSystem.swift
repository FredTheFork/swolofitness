import SwiftUI

/// The SWOLO visual language.
///
/// Every value here comes from the owner-supplied reference images: a near-black
/// canvas, off-white surfaces, very large compressed display type, generous
/// 28 pt card radii, hairline strokes and a single ice-mint accent used only for
/// state. Screens must draw from these tokens rather than inventing values.
public enum SwoloPalette {
    /// Base canvas. Reference screens are near-black, not pure black.
    public static let ink = Color(hex: 0x09090B)
    /// Cards and bars that sit on the canvas.
    public static let inkElevated = Color(hex: 0x121316)
    /// Nested controls inside a card.
    public static let inkRaised = Color(hex: 0x1B1D21)
    /// The inverse, high-contrast surface used for primary actions and stat tiles.
    public static let paper = Color(hex: 0xF4F4F1)
    public static let paperMuted = Color(hex: 0xE3E3DF)

    public static let textPrimary = Color(hex: 0xF6F6F4)
    public static let textSecondary = Color(hex: 0x9BA0A6)
    public static let textTertiary = Color(hex: 0x686E75)
    /// Text on a paper surface.
    public static let textInverse = Color(hex: 0x0B0B0D)

    public static let accent = Color(hex: 0x7BEEE0)
    public static let warning = Color(hex: 0xF5B942)
    public static let danger = Color(hex: 0xFF5F56)

    public static let hairline = Color.white.opacity(0.10)
    public static let glass = Color.white.opacity(0.05)
    public static let glassStrong = Color.white.opacity(0.14)
}

public enum SwoloRadius {
    public static let card: CGFloat = 26
    public static let control: CGFloat = 16
    public static let chip: CGFloat = 999
}

public enum SwoloMetrics {
    public static let screenPadding: CGFloat = 20
    public static let cardPadding: CGFloat = 18
    public static let controlHeight: CGFloat = 54
}

/// Every style is a semantic system style, so the whole app grows with the
/// reader's Dynamic Type setting. Fixed point sizes are forbidden on text;
/// use `swoloFont(_:weight:)` when a specific size is required.
public enum SwoloType {
    /// Display sizes use compressed SF, the closest system equivalent of the
    /// condensed poster type in the references.
    public static func display(_ size: CGFloat) -> Font {
        // Keep the hierarchy of the reference screens while every step stays a
        // semantic style that grows with Dynamic Type.
        switch size {
        case 36...:
            return .system(.largeTitle, design: .default).weight(.black)
        case 26..<36:
            return .system(.title, design: .default).weight(.black)
        default:
            return .system(.title2, design: .default).weight(.black)
        }
    }
    public static let title = Font.system(.title2, design: .default).weight(.bold)
    public static let headline = Font.system(.headline, design: .default).weight(.semibold)
    public static let body = Font.system(.subheadline, design: .default)
    public static let callout = Font.system(.callout, design: .default).weight(.medium)
    public static let label = Font.system(.caption, design: .default).weight(.semibold)
    public static let caption = Font.system(.caption, design: .default)
    public static let numeral = Font.system(.title, design: .default)
        .weight(.black)
        .monospacedDigit()
}

/// A system font of the given point size that still scales with Dynamic Type.
/// `@ScaledMetric` reads the environment, so call sites keep their layout and
/// gain accessibility sizes without a fixed-size regression.
public struct SwoloScaledFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight

    public init(
        size: CGFloat,
        weight: Font.Weight = .regular,
        relativeTo style: Font.TextStyle = .body
    ) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
        self.weight = weight
    }

    public func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight))
    }
}

public extension View {
    func swoloFont(
        _ size: CGFloat,
        weight: Font.Weight = .regular,
        relativeTo style: Font.TextStyle = .body
    ) -> some View {
        modifier(SwoloScaledFont(size: size, weight: weight, relativeTo: style))
    }
}

public extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }
}

public extension View {
    /// Large compressed heading, as used for "WORKOUT", "DIARY" and "FILE".
    func swoloDisplay(_ size: CGFloat = 40) -> some View {
        self
            .font(SwoloType.display(size))
            .fontWidth(.compressed)
            .tracking(-0.4)
    }

    /// Small uppercase eyebrow above a heading.
    func swoloEyebrow() -> some View {
        self
            .font(SwoloType.label)
            .textCase(.uppercase)
            .tracking(1.2)
            .foregroundStyle(SwoloPalette.textTertiary)
    }

    /// Page canvas: near-black with the single soft accent bloom of the references.
    func swoloCanvas() -> some View {
        self.background(SwoloCanvasBackground())
    }

    /// Form and List screens keep their behaviour but lose the system surface.
    func swoloPlainSurface() -> some View {
        self
            .scrollContentBackground(.hidden)
            .background(SwoloPalette.ink)
    }
}

/// The app canvas. The references are flat near-black with no decorative light
/// source, so the canvas stays flat and the photography carries the screen.
public struct SwoloCanvasBackground: View {
    public init() {}

    public var body: some View {
        SwoloPalette.ink.ignoresSafeArea()
    }
}
