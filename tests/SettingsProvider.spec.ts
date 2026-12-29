import * as path from "path";
import { mock } from "ts-mockito";
import { IDebugConfiguration, IWorkspaceConfiguration, IWorkspaceFolder, SettingsProvider } from '../src/Infrastructure/Infrastructure';
import { Log } from 'vscode-test-adapter-util';
import { expect } from "chai";
import ExecutableRunner from '../src/Infrastructure/ExecutableRunner';


class TestSettingsProvider extends SettingsProvider {
    protected config: IWorkspaceConfiguration;
    private filesToFind: string[];

    constructor(logger: Log, vscodeSettings: IWorkspaceConfiguration, filesToFind: string[]) {
        super(logger);

        this.config = vscodeSettings;
        this.filesToFind = filesToFind;
    }
    protected GetConfig(section: string): IWorkspaceConfiguration {
        return this.config;
    }
    
    public GetPreLaunchTask(): string {
        return this.config.preLaunchTask;
    }

    GetObjDumpPath(): string {
        return this.config.objDumpExecutable ?? "";
    }
    GetTestRunners(): string[] {
        return this.SplitRunners(this.config.testExecutable);
    }
    GetTestPath(): string {
        return this.ResolveSettingsVariable(this.config.testExecutablePath);
    }
    GetDebugConfiguration(): (IDebugConfiguration | undefined) {
        return {
            name: "",
            args: undefined,
            program: undefined,
            target: undefined
        }
    }
    GetWorkspaceFolders(): readonly IWorkspaceFolder[] | undefined {
        return [{
            name: "myWorkspace",
            index: 1,
            uri: "."
        }];
    }
    GetIgnoreStderr(): boolean {
        return this.config.ignoreStderr ?? false;
    }
    GetMaxBuffer(): number {
        return this.config.maxBuffer ?? 52428800;
    }
    protected GetCurrentFilename(): string {
        return "myFile.c";
    }
    protected GetCurrentWorkspaceFolder(): string {
        return "myFolder";
    }
    protected GlobFiles(wildcardString: string): string[] {
        if(wildcardString.indexOf("*") === -1)
            return [wildcardString];
        const splitPath = wildcardString.split("/");
        const testPrefix = splitPath.slice(-1)[0].slice(0, -1);
        const binFolder = splitPath.slice(0, -1).join("/")
        return this.filesToFind
            .filter(f => f.indexOf(testPrefix) != -1)
            .map(file => `${binFolder}/${file}`);
    }
}

describe("SettingsProvider should", () => {
    const config: IWorkspaceConfiguration = {
        debugLaunchConfigurationName: "",
        objDumpExecutable: "",
        logfile: "",
        logpanel: false,
        testExecutable: "",
        testExecutablePath: "",
        testLocationFetchMode: "",
        preLaunchTask: "",
        ignoreStderr: false,
        maxBuffer: undefined
    };
    let filesToFind = [""];

    it("return all executables", () => {
        const logger = mock<Log>();
        const expectedPath = "/mnt/myPath/myExecutable";

        config.testExecutable = "/mnt/myPath/myExecutable";

        const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

        const actualPath = settingsProvider.GetTestRunners()
        expect(actualPath).to.have.members([expectedPath]);
    })

    it("return all executables with wildcard", () => {
        const logger = mock<Log>();
        const expectedPath = [
            "myFolder/unittest/build/HAL_UnitTests1",
            "myFolder/unittest/build/HAL_UnitTests2",
            "myFolder/unittest/build/HAL_UnitTests3"];

        config.testExecutable = "${workspaceFolder}/unittest/build/HAL_UnitTests*";
        filesToFind = [
            "HAL_UnitTests1",
            "HAL_UnitTests2",
            "HAL_UnitTests3",
        ]
        const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

        const actualPath = settingsProvider.GetTestRunners()
        expect(actualPath).to.be.deep.eq(expectedPath);
    })

    it("return all executables in different paths with wildcard", () => {
        const logger = mock<Log>();
        const expectedPath = [
            "myFolder/app/build/App_UnitTests1",
            "myFolder/app/build/App_UnitTests2",
            "myFolder/hal/build/HAL_UnitTests1",
            "myFolder/hal/build/HAL_UnitTests2",
            "myFolder/hal/build/HAL_UnitTests3",
            "myFolder/pal/build/PAL_UnitTests1",
        ];

        config.testExecutable = "${workspaceFolder}/app/build/App_UnitTests*;" +
            "${workspaceFolder}/pal/build/PAL_UnitTests*;" +
            "${workspaceFolder}/hal/build/HAL_UnitTests*";
        filesToFind = [
            "App_UnitTests1",
            "App_UnitTests2",
            "HAL_UnitTests1",
            "HAL_UnitTests2",
            "HAL_UnitTests3",
            "PAL_UnitTests1"
        ]
        const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

        const actualPath = settingsProvider.GetTestRunners()
        expect(actualPath).to.have.members(expectedPath);
    })

    describe("testExecutablePath variable resolution", () => {
        it("should resolve ${workspaceFolder} in testExecutablePath", () => {
            const logger = mock<Log>();
            config.testExecutablePath = "${workspaceFolder}/test";
            const expectedPath = "myFolder/test";

            const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

            const actualPath = settingsProvider.GetTestPath();
            expect(actualPath).to.equal(expectedPath);
        });

        it("should return empty string when testExecutablePath is empty", () => {
            const logger = mock<Log>();
            config.testExecutablePath = "";

            const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

            const actualPath = settingsProvider.GetTestPath();
            expect(actualPath).to.equal("");
        });

        it("should return string as-is when no variables present", () => {
            const logger = mock<Log>();
            config.testExecutablePath = "/absolute/path/test";

            const settingsProvider = new TestSettingsProvider(logger, config, filesToFind);

            const actualPath = settingsProvider.GetTestPath();
            expect(actualPath).to.equal("/absolute/path/test");
        });
    });

    describe("Enhanced workingDirectory logic with whitespace handling", () => {
        const logger = mock<Log>();
        const testCommand = "/path/to/test/executable";
        const expectedDirname = "/path/to/test";
        const mockProcessExecuter = {
            Exec: () => {},
            ExecFile: () => {},
            KillProcess: () => {}
        };

        it("should use dirname(command) when workingDirectory is empty string", () => {
            const options = { workingDirectory: "" };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(expectedDirname);
        });

        it("should use dirname(command) when workingDirectory is whitespace only", () => {
            const whitespaceOnlyCases = ["   ", "\t", "\n", " \t \n ", "\t\t"];
            
            whitespaceOnlyCases.forEach(whitespace => {
                const options = { workingDirectory: whitespace };
                const runner = new ExecutableRunner(
                    mockProcessExecuter, testCommand, logger, options
                );
                
                const workingDir = runner.WorkingDirectory;
                expect(workingDir).to.equal(expectedDirname, 
                    `Failed for whitespace: "${whitespace}"`);
            });
        });

        it("should use dirname(command) when workingDirectory is undefined", () => {
            const options = { workingDirectory: undefined };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(expectedDirname);
        });

        it("should use dirname(command) when workingDirectory is null", () => {
            const options = { workingDirectory: null as any };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(expectedDirname);
        });

        it("should use dirname(command) when options is undefined", () => {
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, undefined
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(expectedDirname);
        });

        it("should preserve valid workingDirectory and trim whitespace", () => {
            const validPath = "/custom/working/directory";
            const pathWithWhitespace = `  ${validPath}  `;
            
            const options = { workingDirectory: pathWithWhitespace };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(validPath); // Should be trimmed
        });

        it("should preserve valid workingDirectory without whitespace", () => {
            const validPath = "/custom/working/directory";
            
            const options = { workingDirectory: validPath };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(validPath);
        });

        it("should handle relative paths correctly", () => {
            const relativePath = "./relative/path";
            
            const options = { workingDirectory: relativePath };
            const runner = new ExecutableRunner(
                mockProcessExecuter, testCommand, logger, options
            );
            
            const workingDir = runner.WorkingDirectory;
            expect(workingDir).to.equal(relativePath);
        });
    });

    describe("Extended workspace variable substitution", () => {
        class MultiRootTestSettingsProvider extends SettingsProvider {
            protected config: IWorkspaceConfiguration;
            private readonly folders: readonly IWorkspaceFolder[] | undefined;
            private readonly currentFolder: string;
            private readonly filesToFind: string[];

            constructor(
                logger: Log,
                settings: IWorkspaceConfiguration,
                folders: readonly IWorkspaceFolder[] | undefined,
                currentFolder: string,
                filesToFind: string[] = []
            ) {
                super(logger);
                this.config = settings;
                this.folders = folders;
                this.currentFolder = currentFolder;
                this.filesToFind = filesToFind;
            }

            protected GetConfig(_section: string): IWorkspaceConfiguration {
                return this.config;
            }
            public GetPreLaunchTask(): string {
                return this.config.preLaunchTask;
            }
            public GetObjDumpPath(): string {
                return this.ResolveSettingsVariable(this.config.objDumpExecutable);
            }
            public GetTestRunners(): string[] {
                return this.SplitRunners(this.config.testExecutable);
            }
            public GetTestPath(): string {
                return this.ResolveSettingsVariable(this.config.testExecutablePath);
            }
            public GetDebugConfiguration(): IDebugConfiguration | undefined {
                return undefined;
            }
            public GetWorkspaceFolders(): readonly IWorkspaceFolder[] | undefined {
                return this.folders;
            }
            public GetIgnoreStderr(): boolean {
                return this.config.ignoreStderr ?? false;
            }
            public GetMaxBuffer(): number {
                return this.config.maxBuffer ?? 52428800;
            }
            protected GetCurrentFilename(): string {
                return "currentFile.c";
            }
            protected GetCurrentWorkspaceFolder(): string {
                return this.currentFolder;
            }
            protected GlobFiles(wildcardString: string): string[] {
                if (wildcardString.indexOf("*") === -1) {
                    return [wildcardString];
                }
                const splitPath = wildcardString.split("/");
                const testPrefix = splitPath.slice(-1)[0].slice(0, -1);
                const binFolder = splitPath.slice(0, -1).join("/");
                return this.filesToFind
                    .filter(f => f.indexOf(testPrefix) !== -1)
                    .map(file => `${binFolder}/${file}`);
            }
        }

        function createSpyLogger() {
            const infos: string[] = [];
            const warnings: string[] = [];
            const logger = {
                info: (msg: string) => infos.push(msg),
                warn: (msg: string) => warnings.push(msg),
                error: () => {},
                debug: () => {}
            } as unknown as Log;
            return { logger, infos, warnings };
        }

        function createConfig(overrides: Partial<IWorkspaceConfiguration> = {}): IWorkspaceConfiguration {
            return {
                debugLaunchConfigurationName: "",
                objDumpExecutable: "",
                logfile: "",
                logpanel: false,
                testExecutable: "",
                testExecutablePath: "",
                testLocationFetchMode: "",
                preLaunchTask: "",
                ignoreStderr: false,
                maxBuffer: undefined,
                ...overrides
            };
        }

        it("should resolve ${workspaceRoot} and ${WORKSPACEROOT} in testExecutable and testExecutablePath", () => {
            const { logger, warnings } = createSpyLogger();
            const settings = createConfig({
                testExecutable: "${workspaceRoot}/build/ut_*;${WORKSPACEROOT}/bin/runner",
                testExecutablePath: "${workspaceRoot}/build"
            });
            const provider = new MultiRootTestSettingsProvider(
                logger,
                settings,
                [{ name: "Main", index: 0, uri: { fsPath: "/repo/main" } }],
                "/repo/main",
                ["ut_core"]
            );

            expect(provider.GetTestRunners()).to.deep.equal([
                "/repo/main/build/ut_core",
                "/repo/main/bin/runner"
            ]);
            expect(provider.GetTestPath()).to.equal("/repo/main/build");
            expect(warnings).to.have.lengthOf(0);
        });

        it("should resolve ${workspaceFolder:<name>} with string and fsPath URIs", () => {
            const { logger, warnings } = createSpyLogger();
            const folders: IWorkspaceFolder[] = [
                { name: "Tests", index: 0, uri: { fsPath: "/ws/tests" } },
                { name: "Source", index: 1, uri: "/ws/source" }
            ];
            const settings = createConfig({
                testExecutable: "${workspaceFolder:Tests}/unit/myTest;${WORKSPACEFOLDER:Source}/bin/appTest",
                testExecutablePath: "${workspaceFolder:Tests}/unit"
            });
            const provider = new MultiRootTestSettingsProvider(logger, settings, folders, "/ws/tests");

            expect(provider.GetTestRunners()).to.deep.equal([
                "/ws/tests/unit/myTest",
                "/ws/source/bin/appTest"
            ]);
            expect(provider.GetTestPath()).to.equal("/ws/tests/unit");
            expect(warnings).to.have.lengthOf(0);
        });

        it("should match named workspace folders case-sensitively and warn when not found", () => {
            const { logger, warnings } = createSpyLogger();
            const folders: IWorkspaceFolder[] = [
                { name: "Tests", index: 0, uri: { fsPath: "/ws/tests" } }
            ];
            const settings = createConfig({
                testExecutablePath: "${workspaceFolder:tests}/build"
            });
            const provider = new MultiRootTestSettingsProvider(logger, settings, folders, "/ws/tests");

            expect(provider.GetTestPath()).to.equal("${workspaceFolder:tests}/build");
            expect(warnings).to.have.lengthOf(1);
            expect(warnings[0]).to.include("${workspaceFolder:tests}");
        });

        it("should resolve ${workspaceFolderBasename} and warn when workspace folder is empty", () => {
            const folderPath = path.join("root", "projects", "firmware");
            const { logger, warnings } = createSpyLogger();
            const provider = new MultiRootTestSettingsProvider(
                logger,
                createConfig({ testExecutablePath: "${workspaceFolderBasename}/out" }),
                undefined,
                folderPath
            );
            expect(provider.GetTestPath()).to.equal("firmware/out");
            expect(warnings).to.have.lengthOf(0);

            const emptySpy = createSpyLogger();
            const emptyProvider = new MultiRootTestSettingsProvider(
                emptySpy.logger,
                createConfig({ testExecutablePath: "${workspaceFolderBasename}/out" }),
                undefined,
                ""
            );
            expect(emptyProvider.GetTestPath()).to.equal("${workspaceFolderBasename}/out");
            expect(emptySpy.warnings).to.have.lengthOf(1);
            expect(emptySpy.warnings[0]).to.include("${workspaceFolderBasename}");
        });

        it("should substitute values in a single pass without expanding $ patterns or nested tokens", () => {
            const { logger, warnings } = createSpyLogger();
            const literalPath = "/ws/a$&b$$c/${workspaceFolder}";
            const settings = createConfig({
                testExecutablePath: "${workspaceFolder:Literal}/build/${workspaceFolder}"
            });
            const provider = new MultiRootTestSettingsProvider(
                logger,
                settings,
                [{ name: "Literal", index: 0, uri: { fsPath: literalPath } }],
                "/ws/primary"
            );

            expect(provider.GetTestPath()).to.equal(`${literalPath}/build//ws/primary`);
            expect(warnings).to.have.lengthOf(0);
        });

        it("should emit a single warning listing all unresolved variables", () => {
            const { logger, warnings } = createSpyLogger();
            const settings = createConfig({
                testExecutablePath: "${workspaceFolder:Missing}/${unknownVar}/build"
            });
            const provider = new MultiRootTestSettingsProvider(
                logger,
                settings,
                [{ name: "Tests", index: 0, uri: { fsPath: "/ws/tests" } }],
                "/ws/tests"
            );

            expect(provider.GetTestPath()).to.equal("${workspaceFolder:Missing}/${unknownVar}/build");
            expect(warnings).to.have.lengthOf(1);
            expect(warnings[0]).to.include("${workspaceFolder:Missing}");
            expect(warnings[0]).to.include("${unknownVar}");
        });
    });

    describe("VscodeSettingsProvider workspace scoping", () => {
        const nodeModule = require("module");
        let originalLoad: any;

        afterEach(() => {
            if (originalLoad) {
                nodeModule._load = originalLoad;
                originalLoad = undefined;
            }
            const providerPath = require.resolve("../src/Infrastructure/VscodeSettingsProvider");
            delete require.cache[providerPath];
        });

        it("should scope initial config, workspace folder, and config change listener to the given WorkspaceFolder", () => {
            const folderA = { name: "App", index: 0, uri: { fsPath: "/ws/app" } };
            const folderB = { name: "Tests", index: 1, uri: { fsPath: "/ws/tests" } };
            const getConfigCalls: Array<{ section: string; scope: any }> = [];
            const affectsCalls: Array<{ section: string; scope: any }> = [];
            let changeListener: ((event: any) => void) | undefined;
            let activeTestPath = "${workspaceFolder}/initial";

            const mockVscode = {
                workspace: {
                    workspaceFolders: [folderA, folderB],
                    getConfiguration: (section: string, scope?: any) => {
                        getConfigCalls.push({ section, scope });
                        return {
                            debugLaunchConfigurationName: "",
                            logfile: "",
                            logpanel: false,
                            objDumpExecutable: "",
                            testExecutable: "",
                            testExecutablePath: scope === folderB.uri ? activeTestPath : "/wrong/folder",
                            testLocationFetchMode: "disabled",
                            preLaunchTask: "",
                            ignoreStderr: false,
                            maxBuffer: undefined
                        };
                    },
                    onDidChangeConfiguration: (cb: (event: any) => void) => {
                        changeListener = cb;
                        return { dispose: () => {} };
                    }
                },
                window: {
                    activeTextEditor: undefined
                }
            };

            originalLoad = nodeModule._load;
            nodeModule._load = function (request: string, parent: any, isMain: boolean) {
                if (request === "vscode") {
                    return mockVscode;
                }
                return originalLoad.call(this, request, parent, isMain);
            };

            const providerPath = require.resolve("../src/Infrastructure/VscodeSettingsProvider");
            delete require.cache[providerPath];
            const VscodeSettingsProvider = require(providerPath).default;

            const logger = {
                info: () => {},
                warn: () => {},
                error: () => {},
                debug: () => {}
            } as unknown as Log;

            const provider = new VscodeSettingsProvider(logger, folderB);

            expect(getConfigCalls.length).to.be.greaterThanOrEqual(2);
            expect(getConfigCalls[getConfigCalls.length - 1]).to.deep.equal({
                section: "cpputestTestAdapter",
                scope: folderB.uri
            });
            expect(provider.GetTestPath()).to.equal("/ws/tests/initial");

            activeTestPath = "${workspaceFolder}/updated";
            expect(changeListener).to.be.a("function");
            changeListener!({
                affectsConfiguration: (section: string, scope?: any) => {
                    affectsCalls.push({ section, scope });
                    return section === "cpputestTestAdapter" && scope === folderB.uri;
                }
            });

            expect(affectsCalls).to.deep.equal([
                { section: "cpputestTestAdapter", scope: folderB.uri }
            ]);
            expect(provider.GetTestPath()).to.equal("/ws/tests/updated");
        });
    });
});