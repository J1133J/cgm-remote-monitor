import Foundation

struct GroceryItem: Identifiable, Codable {
    let id: UUID
    var name: String
    var quantity: String?
    var unit: String?
    var isSelected: Bool

    init(id: UUID = UUID(), name: String, quantity: String? = nil, unit: String? = nil, isSelected: Bool = true) {
        self.id = id
        self.name = name
        self.quantity = quantity
        self.unit = unit
        self.isSelected = isSelected
    }

    var displayName: String {
        var parts: [String] = []
        if let qty = quantity { parts.append(qty) }
        if let u = unit { parts.append(u) }
        parts.append(name)
        return parts.joined(separator: " ")
    }
}

struct ClaudeResponse: Codable {
    let content: [ClaudeContent]

    struct ClaudeContent: Codable {
        let type: String
        let text: String?
    }
}

struct ClaudeRequest: Codable {
    let model: String
    let max_tokens: Int
    let thinking: Thinking
    let messages: [ClaudeMessage]

    struct Thinking: Codable {
        let type: String
    }
}

struct ClaudeMessage: Codable {
    let role: String
    let content: [ClaudeMessageContent]

    struct ClaudeMessageContent: Codable {
        let type: String
        let text: String?
        let source: ImageSource?

        struct ImageSource: Codable {
            let type: String
            let media_type: String
            let data: String
        }
    }
}

struct ParsedGroceryList: Codable {
    let items: [ParsedItem]

    struct ParsedItem: Codable {
        let name: String
        let quantity: String?
        let unit: String?
    }
}
