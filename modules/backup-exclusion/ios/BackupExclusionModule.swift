import ExpoModulesCore

public final class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

    // A folder marked this way takes everything in it, now and later, out of iCloud and computer backups.
    Function("exclude") { (uri: String) in
      guard var url = URL(string: uri), url.isFileURL else {
        throw Exception(name: "NotAFileURI", description: "not a file:// URI: \(uri)")
      }
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }
  }
}
