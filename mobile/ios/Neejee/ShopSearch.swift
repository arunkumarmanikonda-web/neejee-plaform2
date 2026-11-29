import Foundation

struct ShopMatch: Identifiable {
    let title: String
    let detail: String
    let destination: URL
    let thumbnail: URL?
    var id: URL { destination }
}

struct ShopResponse: Decodable {
    private struct Product: Decodable {
        let slug: String
        let name: String
        let sellingPrice: Int?
        let inStock: Bool?
        let image: String?
    }
    private struct Enquiry: Decodable {
        let id: String
        let name: String
        let group: String
        let image: String?
    }
    private let results: [Product]
    private let enquiries: [Enquiry]

    static func url(_ origin: URL, _ path: String, _ query: [URLQueryItem]) -> URL {
        var parts = URLComponents(url: origin.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        parts.queryItems = query
        // URLSearchParams on the storefront interprets an unescaped plus as a space.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return parts.url!
    }

    func matches(origin: URL) -> [ShopMatch] {
        func valid(_ key: String) -> Bool {
            !key.isEmpty && key != "." && key != ".." && !key.contains("/")
        }
        func photo(_ source: String?) -> URL? {
            guard let source, !source.isEmpty else { return nil }
            return Self.url(origin, "_next/image", [
                URLQueryItem(name: "url", value: source), URLQueryItem(name: "w", value: "128"),
                URLQueryItem(name: "q", value: "75")
            ])
        }
        let money = NumberFormatter()
        money.locale = Locale(identifier: "en_IN")
        money.numberStyle = .decimal
        money.maximumFractionDigits = 2
        let products = results.compactMap { item -> ShopMatch? in
            guard valid(item.slug), !item.name.isEmpty else { return nil }
            let price = item.sellingPrice.flatMap { paise in
                paise > 0 ? money.string(from: NSNumber(value: Double(paise) / 100)) : nil
            }
            var detail = price.map { "₹" + $0 } ?? "View piece"
            if item.inStock == false { detail += " · Out of stock" }
            return ShopMatch(title: item.name, detail: detail,
                             destination: origin.appendingPathComponent("products").appendingPathComponent(item.slug),
                             thumbnail: photo(item.image))
        }
        return products + enquiries.compactMap { item -> ShopMatch? in
            guard valid(item.id), !item.name.isEmpty, ["sarees","suits"].contains(item.group) else { return nil }
            return ShopMatch(title: item.name, detail: "Enquire about this piece",
                             destination: Self.url(origin, "edits/" + item.group, [URLQueryItem(name: "piece", value: item.id)]),
                             thumbnail: photo(item.image))
        }
    }
}
