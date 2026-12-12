import SwiftUI

/// The SWOLO visual language.
///
/// The approved reference is an editorial club profile: a warm near-black
/// canvas, cream paper, one tan accent, wine as the only saturated colour,
/// serif display type, monospaced metadata and hairline rules instead of
/// shadows. Every screen draws from these tokens.
public enum SwoloPalette {
    /// Base canvas. Warm near-black, never pure black.
    public static let ink = Color(hex: 0x0A0A0B)
    /// Panels and bars that sit on the canvas.
    public static let inkElevated = Color(hex: 0x111112)
    /// Inputs and pressed rows.
    public static let inkRaised = Color(hex: 0x17171A)
    /// The cream paper surface: primary actions and print tiles.
    public static let paper = Color(hex: 0xECE8DF)
    public static let paperMuted = Color(hex: 0xDED9CF)

    /// Warm accent used for state, focus and the verified mark.
    public static let tan = Color(hex: 0xC2B39A)
    public static let tanInk = Color(hex: 0x191610)
    /// The one saturated colour, used for live marks and print tiles.
    public static let wine = Color(hex: 0x4B1B1E)

    public static let textPrimary = Color(hex: 0xF2F0EA)
    public static let textSecondary = Color(hex: 0xB9B8BD)
    public static let textTertiary = Color(hex: 0x85848A)
    /// Text on a paper surface.
    public static let textInverse = Color(hex: 0x17150F)

    public static let accent = tan
    public static let warning = Color(hex: 0xD8A15C)
    public static let danger = Color(hex: 0xB4473F)
    public static let live = Color(hex: 0xB4473F)

    public static let hairline = Color.white.opacity(0.09)
    public static let hairlineStrong = Color.white.opacity(0.16)
    public static let glass = Color.white.opacity(0.04)
    public static let glassStrong = Color.white.opacity(0.10)
}

public enum SwoloRadius {
    public static let card: CGFloat = 14
    public static let control: CGFloat = 9
    public static let chip: CGFloat = 6
    public static let sheet: CGFloat = 24
}

public enum SwoloMetrics {
    public static let screenPadding: CGFloat = 18
    public static let cardPadding: CGFloat = 16
    public static let controlHeight: CGFloat = 44
    /// Space a page reserves for the fixed bottom bar.
    public static let bottomBarInset: CGFloat = 96
}

/// Serif carries the display voice, sans carries reading text, mono carries
/// metadata. All styles are semantic, so they grow with Dynamic Type.
public enum SwoloType {
    public static func display(_ size: CGFloat) -> Font {
        switch size {
        case 34...:
            return .system(.largeTitle, design: .serif).weight(.regular)
        case 26..<34:
            return .system(.title, design: .serif).weight(.regular)
        default:
            return .system(.title2, design: .serif).weight(.regular)
        }
    }
    public static let title = Font.system(.title3, design: .serif).weight(.regular)
    public static let headline = Font.system(.headline, design: .default).weight(.semibold)
    public static let body = Font.system(.subheadline, design: .default)
    public static let callout = Font.system(.callout, design: .default).weight(.medium)
    public static let label = Font.system(.caption, design: .default).weight(.medium)
    public static let caption = Font.system(.caption, design: .default)
    /// Small uppercase metadata: eyebrows, stat labels, colophons.
    public static let meta = Font.system(.caption2, design: .monospaced).weight(.medium)
    public static let numeral = Font.system(.title3, design: .default)
        .weight(.semibold)
        .monospacedDigit()
}

/// A system font of the given point size that still scales with Dynamic Type.
public struct SwoloScaledFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight
    private let design: Font.Design

    public init(
        size: CGFloat,
        weight: Font.Weight = .regular,
        design: Font.Design = .default,
        relativeTo style: Font.TextStyle = .body
    ) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
        self.weight = weight
        self.design = design
    }

    public func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight, design: design))
    }
}

public extension View {
    func swoloFont(
        _ size: CGFloat,
        weight: Font.Weight = .regular,
        design: Font.Design = .default,
        relativeTo style: Font.TextStyle = .body
    ) -> some View {
        modifier(
            SwoloScaledFont(
                size: size,
                weight: weight,
                design: design,
                relativeTo: style
            )
        )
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
    /// Editorial display heading. Serif, tight and quietly large.
    func swoloDisplay(_ size: CGFloat = 40) -> some View {
        self
            .font(SwoloType.display(size))
            .tracking(-0.5)
    }

    /// Small uppercase monospaced metadata, as used above headings and under
    /// poster titles.
    func swoloMeta() -> some View {
        self
            .font(SwoloType.meta)
            .textCase(.uppercase)
            .tracking(1.2)
            .foregroundStyle(SwoloPalette.textTertiary)
    }

    /// Small uppercase eyebrow above a heading.
    func swoloEyebrow() -> some View {
        swoloMeta()
    }

    /// Page canvas: flat warm black.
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

/// The app canvas. The reference is flat near-black with no decorative light
/// source, so the canvas stays flat and the photography carries the screen.
public struct SwoloCanvasBackground: View {
    public init() {}

    public var body: some View {
        SwoloPalette.ink.ignoresSafeArea()
    }
}
