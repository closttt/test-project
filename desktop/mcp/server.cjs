#!/usr/bin/env node
// MCP-сервер «Таск менеджера» (stdio). Claude Code / Claude Desktop запускают его бинарником
// приложения в режиме Node:
//   ELECTRON_RUN_AS_NODE=1 "/Applications/Task Manager.app/Contents/MacOS/Task Manager" ".../Resources/mcp/server.cjs"
// Сервер ничего не хранит сам: каждый вызов уходит в запущенное приложение (локальный порт +
// токен из ~/Library/Application Support/Task Manager/mcp.json), а оно выполняет его тем же
// хранилищем CRM, что и клики в интерфейсе, — синхронизация с облаком и виджетом как обычно.
// Приложение не запущено — сервер поднимает его в фоне и ждёт.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFile } = require("child_process");

const VERSION = "1.0.0";
const CONFIG = path.join(os.homedir(), "Library", "Application Support", "Task Manager", "mcp.json");

const PRIORITY = { type: "string", enum: ["high", "medium", "low", "none"], description: "Приоритет: high — Высокий, medium — Средний, low — Низкий, none — без приоритета" };
const DATE = { type: "string", description: "Дата YYYY-MM-DD, или today / tomorrow" };

/** write: true — меняет данные; такие инструменты видны, только если в приложении включён «Доступ на запись». */
const TOOLS = [
  {
    name: "get_today",
    description: "Что стоит на сегодня: задачи на сегодня и просроченные (открытые и закрытые сегодня) и встречи на сегодня.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_tasks",
    description: "Список задач с фильтрами. Возвращает id, название, проект, срок, приоритет, статус, подзадачи.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Название или id проекта; «inbox» — задачи без проекта" },
        status: { type: "string", enum: ["open", "done", "all"], description: "По умолчанию open" },
        due: { type: "string", enum: ["any", "today", "overdue", "week", "none"], description: "Срок: today — на сегодня, overdue — просроченные, week — 7 дней вперёд, none — без срока (бэклог)" },
        query: { type: "string", description: "Поиск по названию и описанию" },
        limit: { type: "number", description: "Сколько вернуть, по умолчанию 50" },
      },
    },
  },
  {
    name: "list_projects",
    description: "Проекты (коробки) с клиентом и числом открытых задач; клиенты; завершённые проекты в архиве.",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean" } } },
  },
  {
    name: "list_notes",
    description: "Заметки: заголовок, текст, проект, дата.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Название или id проекта" },
        query: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "search",
    description: "Поиск по задачам, заметкам, проектам и клиентам сразу.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "add_task",
    write: true,
    description: "Добавить задачу. Без проекта — во «Входящие», без срока — в бэклог.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        project: { type: "string", description: "Название или id проекта" },
        due: DATE,
        priority: PRIORITY,
        description: { type: "string" },
        subtasks: { type: "array", items: { type: "string" } },
      },
      required: ["title"],
    },
  },
  {
    name: "update_task",
    write: true,
    description: "Изменить задачу по id: название, срок (null — снять), приоритет, описание, проект (null — во «Входящие»).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        due: { type: ["string", "null"], description: "YYYY-MM-DD / today / tomorrow, null — без срока" },
        priority: PRIORITY,
        description: { type: "string" },
        project: { type: ["string", "null"] },
      },
      required: ["id"],
    },
  },
  {
    name: "complete_task",
    write: true,
    description: "Закрыть задачу по id (done: false — вернуть в работу).",
    inputSchema: { type: "object", properties: { id: { type: "string" }, done: { type: "boolean" } }, required: ["id"] },
  },
  {
    name: "add_note",
    write: true,
    description: "Добавить заметку (можно привязать к проекту).",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string" }, body: { type: "string" }, project: { type: "string" } },
      required: ["title"],
    },
  },
];

// ── связь с приложением ──

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG, "utf8"));
  } catch {
    return null;
  }
}

function post(cfg, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request(
      { host: "127.0.0.1", port: cfg.port, path: "/call", method: "POST", timeout: 30000, headers: { "content-type": "application/json", authorization: `Bearer ${cfg.token}`, "content-length": Buffer.byteLength(data) } },
      (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => {
          try {
            const json = JSON.parse(out);
            if (res.statusCode !== 200) reject(new Error(json.error || `HTTP ${res.statusCode}`));
            else resolve(json);
          } catch {
            reject(new Error(`Некорректный ответ приложения (HTTP ${res.statusCode})`));
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Приложение не ответило за 30 с")));
    req.on("error", reject);
    req.end(data);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Вызов в приложении; если оно не запущено — запускаем в фоне и ждём до ~25 с. */
async function callApp(name, args) {
  let launched = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    const cfg = readConfig();
    if (cfg && cfg.port && cfg.token) {
      try {
        return await post(cfg, { name, args });
      } catch (e) {
        if (!/ECONNREFUSED|ECONNRESET|socket hang up/.test(String(e && e.message))) throw e;
      }
    }
    if (!launched) {
      launched = true;
      execFile("open", ["-g", "-b", "com.closttt.taskmanager", "--args", "--hidden"], () => {});
    }
    await sleep(500);
  }
  throw new Error("Не удалось связаться с «Таск менеджером». Откройте приложение и повторите.");
}

// ── протокол MCP (JSON-RPC 2.0, по строке на сообщение) ──

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function visibleTools() {
  const write = readConfig()?.write !== false;
  return TOOLS.filter((t) => write || !t.write).map(({ write: _w, ...t }) => t);
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // уведомления (notifications/initialized и т.п.)
  try {
    if (method === "initialize") {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2025-06-18",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "taskmanager", title: "Таск менеджер", version: VERSION },
          instructions:
            "Задачи, проекты (клиенты → проекты), заметки и встречи из CRM «Таск менеджер». Начинай с get_today или list_tasks; меняй задачи по id из списка.",
        },
      });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: visibleTools() } });
    if (method === "tools/call") {
      const name = params?.name;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return send({ jsonrpc: "2.0", id, error: { code: -32602, message: `Нет инструмента ${name}` } });
      try {
        const res = await callApp(name, params?.arguments || {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(res.result, null, 2) }] } });
      } catch (e) {
        return send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: String((e && e.message) || e) }] } });
      }
    }
    if (method === "resources/list") return send({ jsonrpc: "2.0", id, result: { resources: [] } });
    if (method === "prompts/list") return send({ jsonrpc: "2.0", id, result: { prompts: [] } });
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: String((e && e.message) || e) } });
  }
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      continue;
    }
    inFlight++;
    handle(msg).finally(() => {
      inFlight--;
      if (stdinClosed && !inFlight) process.exit(0);
    });
  }
});
// The client closed stdin: answer what is still running, then exit (not before — the reply was lost).
let inFlight = 0;
let stdinClosed = false;
process.stdin.on("end", () => {
  stdinClosed = true;
  if (!inFlight) process.exit(0);
});
