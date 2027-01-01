type TurboWarpExtension = import('@kubohiroya/turbowarp-runtime-adapter/extension').TurboWarpExtension;

/**
 * The TurboWarp VM runtime. Loaded extensions publish their capability objects
 * on it under an `ext_<extension id>` key.
 */
interface TurboWarpRuntime extends Record<string, unknown> {
  ext_kubohiroyacamerasource?: unknown;
  on?: (event: string, listener: () => void) => void;
  off?: (event: string, listener: () => void) => void;
}

type ExtensionHost = import('@kubohiroya/turbowarp-runtime-adapter/extension').ExtensionHost;

interface ScratchApi extends ExtensionHost {
  vm: {
    runtime: TurboWarpRuntime;
  };
}

declare const Scratch: ScratchApi;

/**
 * Vite's inlined worker import.
 *
 * `?worker&inline` yields a constructor and embeds the worker's code in the
 * bundle, which is what keeps this extension one standalone file.
 */
declare module '*?worker&inline' {
  const WorkerConstructor: new () => Worker;
  export default WorkerConstructor;
}

declare module '*?raw' {
  const source: string;
  export default source;
}
