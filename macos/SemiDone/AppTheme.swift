import SwiftUI

enum AppTheme: String, CaseIterable, Identifiable {
    case light
    case dark
    case pink
    case glass

    var id: String { rawValue }

    var label: String {
        switch self {
        case .light: "明亮"
        case .dark: "深色"
        case .pink: "粉色"
        case .glass: "玻璃"
        }
    }

    var preferredScheme: ColorScheme? {
        switch self {
        case .light, .pink: .light
        case .dark: .dark
        case .glass: nil
        }
    }

    var tint: Color {
        switch self {
        case .light: Color(red: 0.15, green: 0.39, blue: 0.92)
        case .dark: Color(red: 0.45, green: 0.62, blue: 0.98)
        case .pink: Color(red: 0.91, green: 0.45, blue: 0.55)
        case .glass: Color(red: 0.35, green: 0.55, blue: 0.95)
        }
    }

    var background: AnyShapeStyle {
        switch self {
        case .light:
            AnyShapeStyle(Color(red: 0.97, green: 0.98, blue: 0.99))
        case .dark:
            AnyShapeStyle(Color(red: 0.09, green: 0.10, blue: 0.12))
        case .pink:
            AnyShapeStyle(Color(red: 0.99, green: 0.96, blue: 0.96))
        case .glass:
            AnyShapeStyle(.ultraThinMaterial)
        }
    }
}

private struct ThemeModifier: ViewModifier {
    @AppStorage(AppPreferences.themeKey) private var themeRaw = AppTheme.light.rawValue

    func body(content: Content) -> some View {
        let theme = AppTheme(rawValue: themeRaw) ?? .light
        content
            .preferredColorScheme(theme.preferredScheme)
            .tint(theme.tint)
            .background(theme.background)
    }
}

extension View {
    func semidoneTheme() -> some View {
        modifier(ThemeModifier())
    }
}
