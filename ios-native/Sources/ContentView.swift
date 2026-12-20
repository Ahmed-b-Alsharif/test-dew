import SwiftUI
import WebKit

private enum DewPalette {
    static let forest = Color(red: 6 / 255, green: 44 / 255, blue: 48 / 255)
    static let gold = Color(red: 229 / 255, green: 212 / 255, blue: 136 / 255)
    static let canvas = Color(red: 0.965, green: 0.965, blue: 0.945)
}

struct ContentView: View {
    @State private var webView: WKWebView?
    @State private var isLoading = true
    @State private var canGoBack = false
    @State private var hasLoadError = false

    private let adminURL = URL(string: "https://dewskincaree.com/admin.html")!

    var body: some View {
        VStack(spacing: 0) {
            header

            if isLoading {
                ProgressView()
                    .tint(DewPalette.forest)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 3)
            }

            AdminWebView(
                url: adminURL,
                webView: $webView,
                isLoading: $isLoading,
                canGoBack: $canGoBack,
                hasLoadError: $hasLoadError
            )
            .background(.white)

            bottomBar
        }
        .background(DewPalette.canvas.ignoresSafeArea())
        .ignoresSafeArea(.container, edges: .bottom)
    }

    private var header: some View {
        HStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(DewPalette.gold)
                    .frame(width: 42, height: 42)
                Image(systemName: "leaf.fill")
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(DewPalette.forest)
            }

            VStack(alignment: .leading, spacing: 2) {
                Text("DEW")
                    .font(.system(size: 20, weight: .black, design: .rounded))
                    .tracking(2.5)
                    .foregroundStyle(.white)
                Text("SKINCARE  ·  ADMIN")
                    .font(.system(size: 9, weight: .semibold))
                    .tracking(1.7)
                    .foregroundStyle(DewPalette.gold)
            }

            Spacer()

            Circle()
                .fill(hasLoadError ? Color.orange : Color.green)
                .frame(width: 8, height: 8)
            Text(hasLoadError ? "Offline" : "Admin")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.white.opacity(0.88))

            Button {
                webView?.reload()
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 38, height: 38)
                    .background(.white.opacity(0.12), in: Circle())
            }
            .accessibilityLabel("Refresh admin")
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 10)
        .background(DewPalette.forest)
    }

    private var bottomBar: some View {
        HStack(spacing: 0) {
            Button {
                if canGoBack { webView?.goBack() }
            } label: {
                Label("Back", systemImage: "chevron.left")
                    .frame(maxWidth: .infinity)
            }
            .disabled(!canGoBack)
            .opacity(canGoBack ? 1 : 0.42)

            Rectangle()
                .fill(DewPalette.forest.opacity(0.12))
                .frame(width: 1, height: 22)

            Button {
                webView?.load(URLRequest(url: adminURL))
            } label: {
                Label("Admin home", systemImage: "house")
                    .frame(maxWidth: .infinity)
            }
        }
        .font(.system(size: 12, weight: .semibold))
        .foregroundStyle(DewPalette.forest)
        .padding(.top, 11)
        .padding(.bottom, 28)
        .background(.white)
        .overlay(alignment: .top) {
            Rectangle().fill(DewPalette.forest.opacity(0.10)).frame(height: 1)
        }
    }
}

private struct AdminWebView: UIViewRepresentable {
    let url: URL
    @Binding var webView: WKWebView?
    @Binding var isLoading: Bool
    @Binding var canGoBack: Bool
    @Binding var hasLoadError: Bool

    func makeCoordinator() -> Coordinator { Coordinator(parent: self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        view.scrollView.contentInsetAdjustmentBehavior = .never
        webView = view
        view.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let parent: AdminWebView

        init(parent: AdminWebView) { self.parent = parent }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = true
                self.parent.hasLoadError = false
                self.parent.canGoBack = webView.canGoBack
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
                self.parent.hasLoadError = false
                self.parent.canGoBack = webView.canGoBack
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            updateFailure(webView)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            updateFailure(webView)
        }

        private func updateFailure(_ webView: WKWebView) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
                self.parent.hasLoadError = true
                self.parent.canGoBack = webView.canGoBack
            }
        }
    }
}
