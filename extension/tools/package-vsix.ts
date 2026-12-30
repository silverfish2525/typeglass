import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import Path from "node:path";
import { deflateRawSync } from "node:zlib";

interface PackageManifest {
  readonly name: string;
  readonly displayName: string;
  readonly description: string;
  readonly version: string;
  readonly publisher: string;
  readonly license: string;
  readonly icon: string;
  readonly categories: readonly string[];
  readonly keywords: readonly string[];
  readonly engines: { readonly vscode: string };
  readonly extensionDependencies: readonly string[];
  readonly files: readonly string[];
}

interface ZipEntry {
  readonly name: string;
  readonly data: Buffer;
}

const extensionRoot = Path.join(process.cwd(), "extension");
const packageJsonText = readFileSync(Path.join(extensionRoot, "package.json"), "utf-8");

// oxlint-disable-next-line typescript/no-unsafe-assignment -- The local extension manifest is trusted input.
const manifest: PackageManifest = JSON.parse(packageJsonText);

const collectFiles = (relativePath: string): string[] => {
  const absolute = Path.join(extensionRoot, relativePath);

  if (!existsSync(absolute)) {
    return [];
  }

  if (statSync(absolute).isDirectory()) {
    const files: string[] = [];

    const entries = readdirSync(absolute, { withFileTypes: true }).toSorted((left, right) =>
      left.name.localeCompare(right.name)
    );

    for (const entry of entries) {
      const child = Path.join(relativePath, entry.name);

      if (entry.isDirectory()) {
        files.push(...collectFiles(child));
      } else {
        files.push(child);
      }
    }

    return files;
  }

  return [relativePath];
};

const xmlEscape = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${xmlEscape(manifest.name)}" Version="${xmlEscape(manifest.version)}" Publisher="${xmlEscape(manifest.publisher)}" />
    <DisplayName>${xmlEscape(manifest.displayName)}</DisplayName>
    <Description xml:space="preserve">${xmlEscape(manifest.description)}</Description>
    <Tags>${xmlEscape(manifest.keywords.join(","))}</Tags>
    <Categories>${xmlEscape(manifest.categories.join(","))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${xmlEscape(manifest.engines.vscode)}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="${xmlEscape(manifest.extensionDependencies.join(","))}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true" />
      <Property Id="Microsoft.VisualStudio.Code.License" Value="LICENSE" />
      <Property Id="Microsoft.VisualStudio.Code.Icon" Value="${xmlEscape(manifest.icon)}" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies>
    <Dependency Id="TypeScriptTeam.native-preview" DisplayName="TypeScript 7" Version="[1.1.0,)" />
  </Dependencies>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true" />
  </Assets>
</PackageManifest>
`;

const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json" />
  <Default Extension="md" ContentType="text/markdown" />
  <Default Extension="txt" ContentType="text/plain" />
  <Default Extension="png" ContentType="image/png" />
  <Default Extension="cjs" ContentType="application/javascript" />
  <Default Extension="vsixmanifest" ContentType="text/xml" />
</Types>
`;

const included = ["package.json", ...manifest.files.flatMap((file) => collectFiles(file))];

const entries: ZipEntry[] = [
  { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf-8") },
  { name: "extension.vsixmanifest", data: Buffer.from(manifestXml, "utf-8") },
  ...included.map((file) => ({
    name: `extension/${file.replaceAll("\\", "/")}`,
    data: readFileSync(Path.join(extensionRoot, file)),
  })),
];

const crcTable = new Uint32Array(256);

for (let index = 0; index < 256; index += 1) {
  let value = index;

  for (let bit = 0; bit < 8; bit += 1) {
    // oxlint-disable-next-line no-bitwise -- ZIP CRC32 uses bitwise operations.
    value = (value & 1) === 1 ? 3_988_292_384 ^ (value >>> 1) : value >>> 1;
  }

  // oxlint-disable-next-line no-bitwise -- ZIP CRC32 uses bitwise operations.
  crcTable[index] = value >>> 0;
}

const crc32 = (data: Buffer): number => {
  let crc = 4_294_967_295;

  for (const byte of data) {
    // oxlint-disable-next-line no-bitwise -- ZIP CRC32 uses bitwise operations.
    crc = (crcTable[(crc ^ byte) & 255] ?? 0) ^ (crc >>> 8);
  }

  // oxlint-disable-next-line no-bitwise -- ZIP CRC32 uses bitwise operations.
  return (crc ^ 4_294_967_295) >>> 0;
};

const localParts: Buffer[] = [];
const centralParts: Buffer[] = [];
let offset = 0;

for (const entry of entries) {
  const name = Buffer.from(entry.name, "utf-8");
  const compressed = deflateRawSync(entry.data, { level: 9 });
  const crc = crc32(entry.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(67_324_752, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(2048, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(23_585, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(entry.data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  localParts.push(local, name, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(33_639_248, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(2048, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(23_585, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(entry.data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, name);
  offset += local.length + name.length + compressed.length;
}

const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
const end = Buffer.alloc(22);

end.writeUInt32LE(101_010_256, 0);

end.writeUInt16LE(0, 4);

end.writeUInt16LE(0, 6);

end.writeUInt16LE(entries.length, 8);

end.writeUInt16LE(entries.length, 10);

end.writeUInt32LE(centralSize, 12);

end.writeUInt32LE(offset, 16);

end.writeUInt16LE(0, 20);

const outputPath = Path.join(extensionRoot, `${manifest.name}-${manifest.version}.vsix`);

writeFileSync(outputPath, Buffer.concat([...localParts, ...centralParts, end]));

process.stdout.write(
  `Packaged ${Path.relative(process.cwd(), outputPath)} (${entries.length} files)\n`
);
