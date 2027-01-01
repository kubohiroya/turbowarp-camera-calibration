import type {SourceBinding, SourceEditorOptions} from '@kubohiroya/turbowarp-extension-data-editor/schema';
import {extensionConfig} from './config.js';
import {calibrationSchemaBundles, decodeCalibrationSource, validateCalibrationSource} from './editor-schema.js';
export function createSourceEditorOptions(nowMs: () => number = Date.now): readonly SourceEditorOptions[] {
  const context = () => ({consumerId: extensionConfig.id, nowMs: nowMs(), settings: null});
  return [
    {apiVersion: 1, extensionId: extensionConfig.id, editorId: 'calibration-source', opcodes: ["importCameraCalibration", "cameraCalibrationJsonValid"].map(opcode => `${extensionConfig.id}_${opcode}`), bindings: [{argument: 'JSON', variants: Object.entries(calibrationSchemaBundles).map(([variantId, schemaBundle]) => ({variantId, format: variantId === 'ros' ? 'yaml' as const : 'json' as const, schemaBundle})), decode: source => {const decoded = decodeCalibrationSource(source); return {...decoded, data: decoded.data as ReturnType<SourceBinding['decode']>['data']};}, validateSource: (source, context) => validateCalibrationSource(source, context)}], validationContext: context}
  ];
}
