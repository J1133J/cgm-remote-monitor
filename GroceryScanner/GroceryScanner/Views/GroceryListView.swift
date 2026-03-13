import SwiftUI

struct GroceryListView: View {
    @Binding var items: [GroceryItem]
    let onAddToCart: () -> Void
    let onSearchItem: (GroceryItem) -> Void
    let onReset: () -> Void

    @State private var editingItemId: UUID? = nil
    @State private var editText: String = ""

    var selectedCount: Int {
        items.filter { $0.isSelected }.count
    }

    var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Grocery List")
                        .font(.title2.bold())
                    Text("\(selectedCount) of \(items.count) items selected")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button(action: onReset) {
                    Image(systemName: "arrow.counterclockwise")
                        .foregroundStyle(.secondary)
                }
                .padding(.leading, 8)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)

            Divider()

            // Select/Deselect All
            HStack {
                Button(action: selectAll) {
                    Label("All", systemImage: "checkmark.circle.fill")
                        .font(.subheadline)
                }
                Spacer()
                Button(action: deselectAll) {
                    Label("None", systemImage: "circle")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            Divider()

            // Items list
            List {
                ForEach($items) { $item in
                    GroceryItemRow(
                        item: $item,
                        isEditing: editingItemId == item.id,
                        editText: $editText,
                        onEditStart: {
                            editingItemId = item.id
                            editText = item.name
                        },
                        onEditEnd: {
                            if !editText.trimmingCharacters(in: .whitespaces).isEmpty {
                                item.name = editText.trimmingCharacters(in: .whitespaces)
                            }
                            editingItemId = nil
                        },
                        onSearch: { onSearchItem(item) }
                    )
                }
                .onDelete { indexSet in
                    items.remove(atOffsets: indexSet)
                }
            }
            .listStyle(.plain)

            Divider()

            // Add to Amazon Cart button
            Button(action: onAddToCart) {
                HStack(spacing: 10) {
                    Image(systemName: "cart.badge.plus")
                        .font(.title3)
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Add \(selectedCount) Items to Amazon")
                            .font(.headline)
                        Text("Opens Amazon Fresh in browser")
                            .font(.caption)
                            .opacity(0.8)
                    }
                    Spacer()
                    Image(systemName: "arrow.up.right")
                        .font(.caption.bold())
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 20)
                .padding(.vertical, 14)
                .background(selectedCount > 0 ? Color.orange : Color.gray)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .disabled(selectedCount == 0)
        }
    }

    private func selectAll() {
        for i in items.indices { items[i].isSelected = true }
    }

    private func deselectAll() {
        for i in items.indices { items[i].isSelected = false }
    }
}

struct GroceryItemRow: View {
    @Binding var item: GroceryItem
    let isEditing: Bool
    @Binding var editText: String
    let onEditStart: () -> Void
    let onEditEnd: () -> Void
    let onSearch: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: { item.isSelected.toggle() }) {
                Image(systemName: item.isSelected ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(item.isSelected ? .orange : .secondary)
            }
            .buttonStyle(.plain)

            if isEditing {
                TextField("Item name", text: $editText)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(onEditEnd)
                Button("Done", action: onEditEnd)
                    .font(.subheadline.bold())
                    .foregroundStyle(.orange)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.name)
                        .font(.body)
                        .foregroundStyle(item.isSelected ? .primary : .secondary)
                    if item.quantity != nil || item.unit != nil {
                        HStack(spacing: 4) {
                            if let qty = item.quantity {
                                Text(qty)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            if let unit = item.unit {
                                Text(unit)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                .onTapGesture(count: 2, perform: onEditStart)

                Spacer()

                Button(action: onSearch) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(.secondary)
                        .font(.subheadline)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}
