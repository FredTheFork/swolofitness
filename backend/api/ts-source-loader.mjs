import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * Node cannot run this NestJS source directly with esbuild-based loaders:
 * Nest needs `design:paramtypes`, and esbuild does not emit decorator metadata.
 * TypeScript's transpiler does, so the development/source path uses this small
 * ESM loader. Production still runs the ordinary tsup bundle.
 */
export async function resolve(specifier, context, nextResolve) {
  if (
    specifier.startsWith('.') &&
    specifier.endsWith('.js') &&
    context.parentURL?.endsWith('.ts')
  ) {
    return {
      url: new URL(`${specifier.slice(0, -3)}.ts`, context.parentURL).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (!url.endsWith('.ts')) return nextLoad(url, context);
  const source = await readFile(new URL(url), 'utf8');
  const output = ts.transpileModule(source, {
    fileName: new URL(url).pathname,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      useDefineForClassFields: false,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  return { format: 'module', source: output.outputText, shortCircuit: true };
}
