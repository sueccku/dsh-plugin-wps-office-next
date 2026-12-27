"use strict";
/**
 * Input: 运行环境与启动参数
 * Output: MCP Server 导出与启动日志
 * Pos: MCP 服务入口模块。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * WPS Office MCP Server - 入口文件
 * 老王出品，让AI能操控WPS Office
 *
 * 启动方式：
 * - 开发模式：npm run dev
 * - 生产模式：npm run build && npm start
 */
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const mcp_server_1 = require("./server/mcp-server");
const logger_1 = require("./utils/logger");
/**
 * 主函数 - 程序入口
 */
async function main() {
    const mainLogger = (0, logger_1.createChildLogger)('Main');
    mainLogger.info('='.repeat(50));
    mainLogger.info('WPS Office MCP Server');
    mainLogger.info('老王出品，必属精品');
    mainLogger.info('='.repeat(50));
    // The reported server version follows the published bundle version, so there is exactly one
    // place to bump on release (the root package.json). Falls back if the file cannot be read.
    let bundleVersion = '0.0.0';
    try {
        bundleVersion = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(__dirname, '..', '..', 'package.json'), 'utf8')).version || bundleVersion;
    }
    catch { /* the version is informational; never fail startup over it */ }
    // 创建服务器实例
    const server = (0, mcp_server_1.createMcpServer)({
        name: 'wps-office-mcp',
        version: bundleVersion,
        debug: process.env.DEBUG === 'true',
    });
    // A stdio MCP client can close the pipe with EOF instead of sending a signal. The transport
    // does not emit an 'end' handler, and a resident PowerShell child keeps Node's loop alive, so
    // without these listeners the server and its host would survive as a "living zombie" pair that
    // still owns the WPS lease. All exits go through one idempotent path.
    let shuttingDown = null;
    const gracefulShutdown = (reason, exitCode) => {
        if (shuttingDown)
            return shuttingDown;
        shuttingDown = (async () => {
            mainLogger.info(`Shutting down (${reason})...`);
            let forced;
            try {
                const timeout = new Promise((resolve) => {
                    // Do not let a wedged COM thread keep the Node process alive forever. The host is
                    // asked nicely first; ComHost.stop() itself has a bounded wait and hard-kills after it.
                    forced = setTimeout(() => {
                        mainLogger.error('Graceful shutdown timed out; exiting');
                        resolve();
                    }, 8000);
                });
                await Promise.race([server.stop().catch((error) => {
                        mainLogger.error('Error during shutdown', error);
                    }), timeout]);
                mainLogger.info('Server stopped successfully');
                process.exitCode = exitCode;
            }
            catch (error) {
                mainLogger.error('Error during shutdown', error);
                process.exitCode = 1;
            }
            finally {
                if (forced)
                    clearTimeout(forced);
                // Flush stderr/stdout before leaving; the MCP transport is closed by server.stop().
                process.exit(process.exitCode ?? exitCode);
            }
        })();
        return shuttingDown;
    };
    // Process signals, stdio EOF and the last-resort uncaught paths all share one shutdown.
    process.on('SIGINT', () => { void gracefulShutdown('SIGINT', 0); });
    process.on('SIGTERM', () => { void gracefulShutdown('SIGTERM', 0); });
    process.on('SIGHUP', () => { void gracefulShutdown('SIGHUP', 0); });
    process.stdin.on('end', () => { void gracefulShutdown('stdin end', 0); });
    process.stdin.on('close', () => { void gracefulShutdown('stdin close', 0); });
    process.on('uncaughtException', (error) => {
        mainLogger.error('Uncaught exception', error);
        void gracefulShutdown('uncaughtException', 1);
    });
    process.on('unhandledRejection', (reason) => {
        mainLogger.error('Unhandled rejection', reason);
        void gracefulShutdown('unhandledRejection', 1);
    });
    try {
        // 启动服务器
        await server.start();
        const status = server.getStatus();
        mainLogger.info('Server is running', status);
        mainLogger.info('Waiting for MCP client connection...');
        // 服务器会一直运行，等待MCP客户端连接
        // stdio传输层会保持进程活跃
    }
    catch (error) {
        mainLogger.error('Failed to start server', error);
        process.exit(1);
    }
}
// 如果是直接运行而不是被导入，则启动服务器
if (require.main === module) {
    main().catch((error) => {
        logger_1.log.error('Fatal error', error);
        process.exit(1);
    });
}
exports.default = main;
//# sourceMappingURL=index.js.map