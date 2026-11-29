import Foundation

@main
struct ShopSearchChecks {
    static func main() throws {
        let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
        let origin = URL(string: "https://www.neejee.com")!
        let result = try JSONDecoder().decode(ShopResponse.self, from: data).matches(origin: origin)
        precondition(result.count == 4)
        precondition(result[0].destination.path == "/products/istanbul-lamp")
        precondition(result[0].detail == "₹4,999")
        precondition(result[1].detail == "₹1,200.5 · Out of stock")
        precondition(result[2].destination.absoluteString.hasSuffix("/edits/sarees?piece=surkh"))
        precondition(result[3].destination.absoluteString.hasSuffix("/edits/suits?piece=wine-suit"))
        precondition(result[3].detail == "Enquire about this piece" && result[3].thumbnail == nil)
        let literal = ShopResponse.url(origin, "api/search", [URLQueryItem(name: "q", value: "silk + gold & blue")])
        precondition(literal.absoluteString.contains("%2B") && literal.absoluteString.contains("%26"))
        let empty = try JSONDecoder().decode(ShopResponse.self, from: Data(#"{"results":[],"enquiries":[]}"#.utf8))
        precondition(empty.matches(origin: origin).isEmpty)
    }
}
