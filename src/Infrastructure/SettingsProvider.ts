import { basename } from 'path';
import { Log } from 'vscode-test-adapter-util';
import { IWorkspaceFolder } from './IWorkspaceFolder';
import { IDebugConfiguration } from './IDebugConfiguration';
import { IWorkspaceConfiguration } from './IWorkspaceConfiguration';
import { TestLocationFetchMode } from './TestLocationFetchMode';

export abstract class SettingsProvider {
  protected log: Log;
  protected config: IWorkspaceConfiguration;

  constructor(log: Log) {
    const configSection = "cpputestTestAdapter";

    this.log = log;
    this.config = this.GetConfig(configSection);
  }

  protected abstract GetConfig(section: string): IWorkspaceConfiguration;
  public abstract GetObjDumpPath(): string;
  public abstract GetTestRunners(): string[];
  public abstract GetTestPath(): string;
  public abstract GetPreLaunchTask(): string;
  public abstract GetDebugConfiguration(): (IDebugConfiguration | undefined);
  public abstract GetWorkspaceFolders(): readonly IWorkspaceFolder[] | undefined;
  public abstract GetIgnoreStderr(): boolean;
  public abstract GetMaxBuffer(): number;
  protected abstract GetCurrentFilename(): string
  protected abstract GetCurrentWorkspaceFolder(): string
  protected abstract GlobFiles(wildcardString: string): string[]

  public get TestLocationFetchMode(): TestLocationFetchMode {
    switch (this.config.testLocationFetchMode) {
      case 'test query':
        return TestLocationFetchMode.TestQuery;
      case 'debug dump':
        return TestLocationFetchMode.DebugDump;
      case 'auto':
        return TestLocationFetchMode.Auto;
      case 'disabled':
      default:
        return TestLocationFetchMode.Disabled;
    }
  }

  protected IsCCppDebugger(config: any) {
    const isWin = process.platform === "win32";
    // This is my way of saying: If we are using windows check for a config that has an .exe program.
    const executionExtension: boolean = isWin ? config.program.endsWith(".exe") : true;
    return config.request == 'launch' &&
      typeof config.type == 'string' &&
      executionExtension &&
      (config.type.startsWith('cpp') ||
        config.type.startsWith('lldb') ||
        config.type.startsWith('gdb'));
  }

  protected SplitRunners(executablesString: string | undefined): string[] {
    if (executablesString) {
      if (executablesString.indexOf(";") === -1) {
        return this.GlobFiles(this.ResolveSettingsVariable(executablesString));
      }
      return executablesString
        .split(";")
        .map(r => this.ResolveSettingsVariable(r))
        .map(r => this.GlobFiles(r))
        .reduce((flatten, arr) => [...flatten, ...arr]);
    } else {
      return [];
    }
  }

  /**
 * This function converts some of the VSCode variables like workspaceFolder
 * into their corresponding values. This is a workaround for https://github.com/microsoft/vscode/issues/46471
 * @param input Input string from settings.json
 */
  protected ResolveSettingsVariable(input: string | undefined): string {
    if (!input) {
      return "";
    }

    if (!/\$\{[^}]+\}/.test(input)) {
      return input;
    }

    this.log.info(`replacing config variable "${input}"`);
    const unresolved: string[] = [];

    const resolved = input.replace(/\$\{([^}]+)\}/g, (match, rawName: string) => {
      const namedFolderMatch = /^workspaceFolder:(.+)$/i.exec(rawName);
      if (namedFolderMatch) {
        const folderName = namedFolderMatch[1];
        const folder = this.GetWorkspaceFolders()?.find(f => f.name === folderName);
        const fsPath = folder
          ? (typeof folder.uri === "string" ? folder.uri : folder.uri?.fsPath)
          : undefined;
        if (typeof fsPath === "string" && fsPath.length > 0) {
          return fsPath;
        }
        unresolved.push(match);
        return match;
      }

      switch (rawName.toLowerCase()) {
        case "file":
          return this.GetCurrentFilename();
        case "workspacefolder":
        case "workspaceroot":
          return this.GetCurrentWorkspaceFolder();
        case "workspacefolderbasename": {
          const current = this.GetCurrentWorkspaceFolder();
          if (current) {
            return basename(current);
          }
          unresolved.push(match);
          return match;
        }
        default:
          unresolved.push(match);
          return match;
      }
    });

    this.log.info(`replaced variable is now "${resolved}"`);
    if (unresolved.length > 0) {
      this.log.warn(`Could not resolve config variable(s): ${unresolved.join(", ")} in "${input}"`);
    }
    return resolved;
  }
}
