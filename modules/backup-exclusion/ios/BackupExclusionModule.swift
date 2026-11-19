import ExpoModulesCore

public final class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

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
