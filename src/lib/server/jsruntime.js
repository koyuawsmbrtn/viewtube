import { runInNewContext } from 'node:vm';
import { Platform } from 'youtubei.js';

Platform.shim.eval = (data) => runInNewContext(`(function () {\n${data.output}\n})()`, {}, { timeout: 5000 });
