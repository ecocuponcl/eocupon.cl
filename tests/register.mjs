// Compila las fuentes reales en memoria con el TypeScript del proyecto.
import { registerHooks } from "node:module"
import { existsSync, readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import ts from "typescript"
registerHooks({
  resolve(name, context, next) {
    if (name === "next/server") name = "next/server.js"
    if (name === "server-only") return { url: "data:text/javascript,export{}", shortCircuit: true }
    if (name.startsWith("@/")) name = pathToFileURL(name.slice(2)).href
    if (/^(file:|\.)/.test(name) && existsSync(new URL(name + ".ts", context.parentURL))) name += ".ts"
    return next(name, context)
  },
  load(url, context, next) {
    if (!url.endsWith(".ts") || url.includes("/node_modules/")) return next(url, context)
    return {
      shortCircuit: true,
      format: "module",
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      }).outputText,
    }
  },
})
