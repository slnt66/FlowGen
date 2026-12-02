#define AppVersion "1.0.0"

[Setup]
AppId=FlowGen.Coursework
AppName=FlowGen
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\FlowGen
PrivilegesRequired=lowest
OutputDir=installer
OutputBaseFilename=FlowGen-Setup-{#AppVersion}

[Files]
Source: "flowgen-win_x64.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "flowgen.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "resources.neu"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\FlowGen"; Filename: "{app}\flowgen-win_x64.exe"; WorkingDir: "{app}"