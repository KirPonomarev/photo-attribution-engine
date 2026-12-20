#define Product "Photo Attribution Engine"
#define Exe Product + ".exe"

[Setup]
AppId=ru.kirillponomarev.photoattribution
AppName={#Product}
AppVersion={#Version}
AppPublisher=Kirill Ponomarev
AppPublisherURL=https://github.com/KirPonomarev/photo-attribution-engine
AppSupportURL=https://github.com/KirPonomarev/photo-attribution-engine/issues
AppUpdatesURL=https://github.com/KirPonomarev/photo-attribution-engine/releases
VersionInfoVersion={#Version}.0
VersionInfoCompany=Kirill Ponomarev
VersionInfoDescription={#Product} Setup
DefaultDirName={autopf}\{#Product}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\pae.ico
UninstallDisplayIcon={app}\{#Exe}
OutputBaseFilename=Photo-Attribution-Engine-Windows-x64-Setup
WizardStyle=modern
Compression=lzma2/normal
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#Product}"; Filename: "{app}\{#Exe}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#Product}"; Filename: "{app}\{#Exe}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Exe}"; Description: "{cm:LaunchProgram,{#Product}}"; WorkingDir: "{app}"; Flags: nowait postinstall skipifsilent
