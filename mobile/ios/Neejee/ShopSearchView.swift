import SwiftUI

struct ShopSearchView: View {
    let origin: URL
    let open: (URL) -> Void
    let close: () -> Void
    @State private var draft = ""
    @State private var request: Request?
    @State private var phase = Phase.idle
    @FocusState private var editing: Bool
    private struct Request: Equatable {
        let term: String
        let id = UUID()
    }
    private enum Phase {
        case idle, loading, failed, ready([ShopMatch])
    }

    private func search(_ text: String) {
        let term = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(120))
        guard term.count >= 2 else { return }
        editing = false
        phase = .loading
        request = Request(term: term)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Button(action: close) { Label("Back to the shop", systemImage: "chevron.left") }
                Text("Search the collection").font(.system(.largeTitle, design: .serif))
                HStack {
                    TextField("Product, colour or craft", text: $draft)
                        .focused($editing).submitLabel(.search).onSubmit { search(draft) }
                        .textFieldStyle(.roundedBorder)
                    Button("Search") { search(draft) }
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).count < 2)
                }
                HStack {
                    ForEach(["Saree","Suit","Lamp"], id: \.self) { term in
                        Button(term) { draft = term; search(term) }.buttonStyle(.bordered)
                    }
                }
                switch phase {
                case .idle: EmptyView()
                case .loading: ProgressView("Searching the collection…")
                case .failed:
                    Text("Couldn’t load the collection.")
                    if let term = request?.term {
                        Button("Try again") { search(term) }
                        Button("Open the shop") {
                            open(ShopResponse.url(origin, "products", [URLQueryItem(name: "q", value: term)]))
                        }
                    }
                case .ready(let matches):
                    if let term = request?.term {
                        Text(matches.isEmpty ? "No pieces found for “" + term + "”." : "Results for “" + term + "”")
                            .font(.subheadline)
                    }
                    ForEach(matches) { item in
                        Button { open(item.destination) } label: {
                            HStack(spacing: 12) {
                                AsyncImage(url: item.thumbnail) { image in
                                    image.resizable().scaledToFill()
                                } placeholder: { Color.secondary.opacity(0.08) }
                                .frame(width: 56, height: 68).clipped().accessibilityHidden(true)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(item.title).font(.headline)
                                    Text(item.detail).font(.subheadline).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right").accessibilityHidden(true)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityElement(children: .combine)
                    }
                }
                Spacer()
            }.padding(20).frame(maxWidth: 720).frame(maxWidth: .infinity)
        }
        .task(id: request?.id) {
            guard let current = request else { return }
            let url = ShopResponse.url(origin, "api/search", [URLQueryItem(name: "q", value: current.term)])
            do {
                var query = URLRequest(url: url)
                query.timeoutInterval = 10
                query.httpShouldHandleCookies = false
                let (data, response) = try await URLSession.shared.data(for: query)
                guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                      http.url?.host == origin.host else { throw URLError(.badServerResponse) }
                let result = try JSONDecoder().decode(ShopResponse.self, from: data)
                try Task.checkCancellation()
                if request?.id == current.id { phase = .ready(result.matches(origin: origin)) }
            } catch {
                if !Task.isCancelled && request?.id == current.id { phase = .failed }
            }
        }
    }
}
