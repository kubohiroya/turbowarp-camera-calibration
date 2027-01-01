import {requireUnsandboxed} from '@kubohiroya/turbowarp-runtime-adapter/extension';
import {extensionConfig} from './config.js';
import {CameraCalibrationExtension} from './extension.js';

requireUnsandboxed(Scratch, extensionConfig);

Scratch.extensions.register(new CameraCalibrationExtension());
