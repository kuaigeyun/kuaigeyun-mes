import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { normalizePath, type Plugin } from 'vite';
import { getDeferredLocaleScope } from './deferredLocaleScope';

const LANGUAGES = ['zh-CN', 'en-US', 'zh-Hant', 'ja-JP', 'vi-VN', 'lo-LA'] as const;
const PUBLIC_ID = 'virtual:ui-locales';
const CHUNK_PREFIX = 'virtual:ui-locale/';

/** Read string dictionaries without executing source; preserve spread/last-key-wins semantics. */
export function readLocaleDictionary(
  file: string,
  cache = new Map<string, Map<string, string>>(),
  stack = new Set<string>(),
): Map<string, string> {
  const cached = cache.get(file);
  if (cached) return cached;
  if (stack.has(file)) throw new Error(`Circular locale import: ${file}`);
  stack.add(file);
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const imports = new Map<string, string>();
  const constants = new Map<string, ts.Expression>();
  let exported: ts.Expression | undefined;
  let dictionary: ts.ObjectLiteralExpression | undefined;
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause?.name &&
        ts.isStringLiteral(statement.moduleSpecifier)) {
      const base = path.resolve(path.dirname(file), statement.moduleSpecifier.text);
      const target = [base + '.ts', path.join(base, 'index.ts')].find((candidate) => fs.existsSync(candidate));
      if (!target) throw new Error(`Unresolved locale import: ${base}`);
      imports.set(statement.importClause.name.text, target);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer) {
          constants.set(declaration.name.text, declaration.initializer);
        }
      }
    }
    if (ts.isExportAssignment(statement)) exported = statement.expression;
  }
  const visited = new Set<string>();
  while (exported) {
    if (ts.isAsExpression(exported) || ts.isTypeAssertionExpression(exported) ||
        ts.isParenthesizedExpression(exported) || ts.isSatisfiesExpression(exported)) {
      exported = exported.expression;
    } else if (ts.isIdentifier(exported) && !visited.has(exported.text)) {
      visited.add(exported.text);
      exported = constants.get(exported.text);
    } else {
      if (ts.isObjectLiteralExpression(exported)) dictionary = exported;
      break;
    }
  }
  if (!dictionary) throw new Error(`Locale must export a string dictionary: ${file}`);
  const result = new Map<string, string>();
  for (const property of dictionary.properties) {
    if (ts.isSpreadAssignment(property) && ts.isIdentifier(property.expression)) {
      const target = imports.get(property.expression.text);
      if (!target) throw new Error(`Unknown locale spread: ${property.getText(source)}`);
      for (const [key, value] of readLocaleDictionary(target, cache, stack)) result.set(key, value);
    } else if (ts.isPropertyAssignment(property) &&
               (ts.isStringLiteral(property.name) || ts.isIdentifier(property.name)) &&
               ts.isStringLiteralLike(property.initializer)) {
      result.set(property.name.text, property.initializer.text);
    } else {
      throw new Error(`Unsupported locale entry in ${file}: ${property.getText(source).slice(0, 100)}`);
    }
  }
  stack.delete(file);
  cache.set(file, result);
  return result;
}

/** Virtual chunks keep locales/*.ts as the sole editable translation source. */
export function localeChunksPlugin(frontendRoot: string): Plugin {
  const localeRoot = normalizePath(path.resolve(frontendRoot, 'src/locales'));
  const sources = new Map<string, Map<string, string>>();
  let chunks: Map<string, Record<string, string>> | undefined;

  function getChunks() {
    if (chunks) return chunks;
    const result = new Map<string, Record<string, string>>();
    for (const language of LANGUAGES) {
      for (const [key, value] of readLocaleDictionary(path.join(localeRoot, `${language}.ts`), sources)) {
        const id = `${language}/${getDeferredLocaleScope(key) ?? 'core'}`;
        let dictionary = result.get(id);
        if (!dictionary) {
          dictionary = Object.create(null) as Record<string, string>;
          result.set(id, dictionary);
        }
        dictionary[key] = value;
      }
    }
    chunks = result;
    return result;
  }

  return {
    name: 'ui-locale-chunks',
    resolveId(id) {
      if (id === PUBLIC_ID || id.startsWith(CHUNK_PREFIX)) return '\0' + id;
      return null;
    },
    load(id) {
      if (id !== '\0' + PUBLIC_ID && !id.startsWith('\0' + CHUNK_PREFIX)) return null;
      const dictionaries = getChunks();
      for (const file of sources.keys()) this.addWatchFile(file);
      if (id === '\0' + PUBLIC_ID) {
        const loaders = [...dictionaries.keys()].map((key) =>
          `${JSON.stringify(key)}:()=>import(${JSON.stringify(CHUNK_PREFIX + key)}).then(m=>m.default)`,
        );
        return `export default {${loaders.join(',')}};`;
      }
      const key = id.slice(('\0' + CHUNK_PREFIX).length);
      const dictionary = dictionaries.get(key);
      if (!dictionary) throw new Error(`Unknown locale chunk: ${key}`);
      return `export default ${JSON.stringify(dictionary)};`;
    },
    handleHotUpdate(context) {
      if (!normalizePath(context.file).startsWith(localeRoot + '/')) return;
      sources.clear();
      chunks = undefined;
      for (const [id, module] of context.server.moduleGraph.idToModuleMap) {
        if (id.startsWith('\0virtual:ui-locale')) context.server.moduleGraph.invalidateModule(module);
      }
      context.server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}
