import Foundation
import SwiftData

@Model
public final class TaskAttachment {
    public var uuid: UUID = UUID()
    public var name: String = ""
    public var storedName: String = ""
    public var byteSize: Int = 0
    public var createdAt: Date = Date()
    public var task: TaskItem?

    public init(name: String, storedName: String, byteSize: Int) {
        self.uuid = UUID()
        self.name = name
        self.storedName = storedName
        self.byteSize = byteSize
        self.createdAt = Date()
    }
}
