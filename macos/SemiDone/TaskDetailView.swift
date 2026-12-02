import AppKit
import SemiDoneShared
import SwiftData
import SwiftUI
import UniformTypeIdentifiers

struct TaskDetailView: View {
    @Bindable var task: TaskItem
    var onPersist: () -> Void

    @Environment(\.modelContext) private var modelContext
    @State private var importing = false
    @State private var attachmentError: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                titleSection
                notesSection
                dueSection
                pinSection
                repeatSection
                attachmentSection
            }
            .padding(20)
            .frame(maxWidth: 560, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .navigationTitle("待办详情")
        .fileImporter(isPresented: $importing, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            importFiles(result)
        }
    }

    private var titleSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("待办标题")
                .font(.caption)
                .foregroundStyle(.secondary)
            TextField("标题", text: $task.title)
                .textFieldStyle(.roundedBorder)
                .onSubmit(onPersist)
                .onChange(of: task.title) { _, _ in onPersist() }
        }
    }

    private var notesSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("待办描述")
                .font(.caption)
                .foregroundStyle(.secondary)
            TextEditor(text: $task.notes)
                .font(.body)
                .frame(minHeight: 96)
                .padding(6)
                .background(.background)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.secondary.opacity(0.25)))
                .onChange(of: task.notes) { _, _ in onPersist() }
        }
    }

    private var dueSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("截止日期", isOn: dueEnabled)
            if task.dueDate != nil {
                DatePicker(
                    "截止日期",
                    selection: dueDateBinding,
                    displayedComponents: [.date, .hourAndMinute]
                )
                .labelsHidden()
            }
        }
    }

    private var pinSection: some View {
        Toggle("置顶", isOn: $task.isPinned)
            .onChange(of: task.isPinned) { _, _ in onPersist() }
    }

    private var repeatSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Picker("重复", selection: repeatBinding) {
                Text("不重复").tag("")
                ForEach(RepeatUnit.allCases) { unit in
                    Text(unit.listLabel).tag(unit.rawValue)
                }
            }
            .pickerStyle(.menu)
            if task.recurrence != nil {
                Stepper(value: intervalBinding, in: 1...99) {
                    Text(RepeatSchedule.summary(unit: task.recurrence!, interval: task.repeatInterval))
                }
            }
        }
    }

    private var attachmentSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("附件")
                    .font(.headline)
                Spacer()
                Button("添加附件") { importing = true }
            }
            if task.attachments.isEmpty {
                Text("没有附件")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(task.attachments) { attachment in
                    HStack(spacing: 8) {
                        Image(systemName: "paperclip")
                            .foregroundStyle(.secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(attachment.name)
                                .lineLimit(1)
                            Text(ByteCountFormatter.string(fromByteCount: Int64(attachment.byteSize), countStyle: .file))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("打开") { open(attachment) }
                        Button("移除", role: .destructive) { remove(attachment) }
                    }
                }
            }
            if let attachmentError {
                Text(attachmentError)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        }
    }

    private var dueEnabled: Binding<Bool> {
        Binding(
            get: { task.dueDate != nil },
            set: { enabled in
                task.dueDate = enabled ? (task.dueDate ?? Date()) : nil
                task.updatedAt = Date()
                onPersist()
            }
        )
    }

    private var dueDateBinding: Binding<Date> {
        Binding(
            get: { task.dueDate ?? Date() },
            set: { newValue in
                task.dueDate = newValue
                task.updatedAt = Date()
                onPersist()
            }
        )
    }

    private var repeatBinding: Binding<String> {
        Binding(
            get: { task.repeatUnit },
            set: { newValue in
                task.repeatUnit = newValue
                if newValue.isEmpty == false, task.repeatInterval < 1 {
                    task.repeatInterval = 1
                }
                task.updatedAt = Date()
                onPersist()
            }
        )
    }

    private var intervalBinding: Binding<Int> {
        Binding(
            get: { max(1, task.repeatInterval) },
            set: { newValue in
                task.repeatInterval = newValue
                task.updatedAt = Date()
                onPersist()
            }
        )
    }

    private func importFiles(_ result: Result<[URL], Error>) {
        switch result {
        case .failure(let error):
            attachmentError = error.localizedDescription
        case .success(let urls):
            do {
                for url in urls {
                    let imported = try AttachmentFiles.importFile(from: url)
                    let attachment = TaskAttachment(
                        name: imported.name,
                        storedName: imported.storedName,
                        byteSize: imported.byteSize
                    )
                    attachment.task = task
                    modelContext.insert(attachment)
                }
                task.updatedAt = Date()
                attachmentError = nil
                onPersist()
            } catch {
                attachmentError = error.localizedDescription
            }
        }
    }

    private func open(_ attachment: TaskAttachment) {
        guard let url = AttachmentFiles.url(storedName: attachment.storedName) else {
            attachmentError = "找不到附件文件。"
            return
        }
        NSWorkspace.shared.open(url)
    }

    private func remove(_ attachment: TaskAttachment) {
        AttachmentFiles.remove(storedName: attachment.storedName)
        modelContext.delete(attachment)
        task.updatedAt = Date()
        onPersist()
    }
}
