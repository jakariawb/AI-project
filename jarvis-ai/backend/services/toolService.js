import Task from '../models/Task.js';
import Note from '../models/Note.js';
import { performWebSearch } from './searchService.js';

/**
 * Safe recursive-descent arithmetic expression evaluator (no eval / Function).
 * Supports +, -, *, /, %, ^, parentheses, and common Math functions.
 */
export const evaluateMathExpression = (rawExpr) => {
  const expr = String(rawExpr || '').trim();
  if (!expr || expr.length > 200) {
    throw new Error('Expression must be between 1 and 200 characters.');
  }

  let pos = 0;
  const peek = () => expr[pos];
  const skipSpaces = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos += 1;
  };

  const FUNCTIONS = {
    sqrt: Math.sqrt,
    abs: Math.abs,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    log: Math.log10,
    ln: Math.log,
  };

  const CONSTANTS = {
    pi: Math.PI,
    e: Math.E,
  };

  const parseExpression = () => {
    let left = parseTerm();
    while (true) {
      skipSpaces();
      const ch = peek();
      if (ch === '+') {
        pos += 1;
        left += parseTerm();
      } else if (ch === '-') {
        pos += 1;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = () => {
    let left = parsePower();
    while (true) {
      skipSpaces();
      const ch = peek();
      if (ch === '*') {
        pos += 1;
        left *= parsePower();
      } else if (ch === '/') {
        pos += 1;
        const right = parsePower();
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else if (ch === '%') {
        pos += 1;
        left %= parsePower();
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = () => {
    const base = parseUnary();
    skipSpaces();
    if (peek() === '^') {
      pos += 1;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = () => {
    skipSpaces();
    if (peek() === '-') {
      pos += 1;
      return -parseUnary();
    }
    if (peek() === '+') {
      pos += 1;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = () => {
    skipSpaces();
    if (peek() === '(') {
      pos += 1;
      const val = parseExpression();
      skipSpaces();
      if (peek() !== ')') throw new Error('Missing closing parenthesis');
      pos += 1;
      return val;
    }

    if (/[0-9.]/.test(peek() || '')) {
      const start = pos;
      while (pos < expr.length && /[0-9.]/.test(expr[pos])) pos += 1;
      const num = Number(expr.slice(start, pos));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      return num;
    }

    if (/[a-zA-Z]/.test(peek() || '')) {
      const start = pos;
      while (pos < expr.length && /[a-zA-Z]/.test(expr[pos])) pos += 1;
      const ident = expr.slice(start, pos).toLowerCase();
      skipSpaces();
      if (peek() === '(' && FUNCTIONS[ident]) {
        pos += 1;
        const arg = parseExpression();
        skipSpaces();
        if (peek() !== ')') throw new Error(`Missing closing parenthesis for ${ident}`);
        pos += 1;
        return FUNCTIONS[ident](arg);
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, ident)) {
        return CONSTANTS[ident];
      }
      throw new Error(`Unknown identifier: ${ident}`);
    }

    throw new Error(`Unexpected character at position ${pos}`);
  };

  const result = parseExpression();
  skipSpaces();
  if (pos < expr.length) {
    throw new Error(`Unexpected trailing character "${expr[pos]}"`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Calculation did not yield a finite number.');
  }
  return result;
};

export const JARVIS_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'calculate_expression',
      description: 'Safely evaluate a mathematical expression (arithmetic, powers, sqrt, trig, log, pi, e).',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: 'Math expression to evaluate, e.g. "(125 * 4) + sqrt(144)"' },
        },
        required: ['expression'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_current_datetime',
      description: 'Get the current date, time, and day of week. Optionally pass an IANA timezone.',
      parameters: {
        type: 'object',
        properties: {
          timezone: { type: 'string', description: 'Optional IANA timezone, e.g. "Asia/Dhaka" or "America/New_York"' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_user_tasks',
      description: "Retrieve the user's personal tasks from the database.",
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['all', 'pending', 'in_progress', 'completed'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_user_task',
      description: 'Create a new task in the user personal task list when the user explicitly asks to add a task or reminder.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short task title' },
          description: { type: 'string', description: 'Optional task details' },
          priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
          dueDate: { type: 'string', description: 'Optional ISO date string' },
          reminderAt: { type: 'string', description: 'Optional ISO date-time string for alarm/reminder' },
          alarmRepeat: { type: 'string', enum: ['none', 'daily', 'weekdays'], description: 'Alarm repeat schedule' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_user_notes',
      description: "Search the user's personal notes by keyword.",
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search keyword or phrase' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_user_note',
      description: 'Save a personal note when the user explicitly asks to take or save a note.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          content: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          reminderAt: { type: 'string', description: 'Optional ISO date-time string for note alarm' },
          alarmRepeat: { type: 'string', enum: ['none', 'daily', 'weekdays'], description: 'Alarm repeat schedule' },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: 'Fetch current weather conditions for a city using Open-Meteo live weather data.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'City name, e.g. "Dhaka" or "London"' },
        },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the live web for recent or current information. Only call when real-time/up-to-date info is needed.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Web search query' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'request_sensitive_action_confirmation',
      description:
        'Use when the user asks to perform an external or destructive action (e.g., send email, modify calendar event, delete data) so the UI asks for explicit confirmation.',
      parameters: {
        type: 'object',
        properties: {
          actionType: { type: 'string', description: 'e.g. send_email, calendar_event, delete_data' },
          summary: { type: 'string', description: 'Human-readable summary of what will happen if confirmed' },
        },
        required: ['actionType', 'summary'],
      },
    },
  },
];

const fetchWeatherForCity = async (city) => {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
  const geoRes = await fetch(geoUrl);
  if (!geoRes.ok) throw new Error('Weather geocoding service unavailable.');
  const geoData = await geoRes.json();
  const place = geoData.results?.[0];
  if (!place) {
    return { error: `Could not find location "${city}".` };
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&timezone=auto`;
  const weatherRes = await fetch(weatherUrl);
  if (!weatherRes.ok) throw new Error('Weather forecast service unavailable.');
  const weatherData = await weatherRes.json();

  return {
    location: `${place.name}${place.country ? `, ${place.country}` : ''}`,
    timezone: weatherData.timezone,
    current: weatherData.current,
    units: weatherData.current_units,
  };
};

export const executeJarvisTool = async (toolName, rawArgs, userId) => {
  let args = {};
  try {
    args = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : rawArgs || {};
  } catch {
    return { error: 'Invalid tool arguments JSON.' };
  }

  switch (toolName) {
    case 'calculate_expression': {
      try {
        const result = evaluateMathExpression(args.expression);
        return { expression: args.expression, result };
      } catch (err) {
        return { error: err.message };
      }
    }

    case 'get_current_datetime': {
      const now = new Date();
      const tz = args.timezone || 'UTC';
      try {
        const formatted = new Intl.DateTimeFormat('en-US', {
          dateStyle: 'full',
          timeStyle: 'long',
          timeZone: tz,
        }).format(now);
        return { iso: now.toISOString(), timezone: tz, formatted };
      } catch {
        return { iso: now.toISOString(), timezone: 'UTC', formatted: now.toUTCString() };
      }
    }

    case 'list_user_tasks': {
      const filter = { userId };
      if (args.status && args.status !== 'all') filter.status = args.status;
      const tasks = await Task.find(filter).sort({ createdAt: -1 }).limit(20).lean();
      return {
        count: tasks.length,
        tasks: tasks.map((t) => ({
          id: t._id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
        })),
      };
    }

    case 'create_user_task': {
      if (!args.title) return { error: 'Task title is required.' };
      const reminderDate = args.reminderAt ? new Date(args.reminderAt) : null;
      const validReminder = reminderDate && !Number.isNaN(reminderDate.getTime()) ? reminderDate : null;
      const task = await Task.create({
        userId,
        title: String(args.title).slice(0, 200),
        description: args.description ? String(args.description).slice(0, 2000) : '',
        priority: ['low', 'medium', 'high', 'urgent'].includes(args.priority) ? args.priority : 'medium',
        dueDate: args.dueDate ? new Date(args.dueDate) : null,
        reminderAt: validReminder,
        alarmEnabled: Boolean(validReminder),
        alarmRepeat: ['none', 'daily', 'weekdays'].includes(args.alarmRepeat) ? args.alarmRepeat : 'none',
      });
      return {
        created: true,
        task: {
          id: task._id,
          title: task.title,
          priority: task.priority,
          status: task.status,
          reminderAt: task.reminderAt,
          alarmEnabled: task.alarmEnabled,
        },
      };
    }

    case 'search_user_notes': {
      const q = String(args.query || '').trim();
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const notes = await Note.find({
        userId,
        $or: [{ title: regex }, { content: regex }, { tags: regex }],
      })
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();
      return {
        count: notes.length,
        notes: notes.map((n) => ({
          id: n._id,
          title: n.title,
          content: n.content.slice(0, 400),
          tags: n.tags,
        })),
      };
    }

    case 'create_user_note': {
      if (!args.title || !args.content) return { error: 'Note title and content are required.' };
      const reminderDate = args.reminderAt ? new Date(args.reminderAt) : null;
      const validReminder = reminderDate && !Number.isNaN(reminderDate.getTime()) ? reminderDate : null;
      const note = await Note.create({
        userId,
        title: String(args.title).slice(0, 200),
        content: String(args.content).slice(0, 20000),
        tags: Array.isArray(args.tags) ? args.tags.map(String).slice(0, 10) : [],
        reminderAt: validReminder,
        alarmEnabled: Boolean(validReminder),
        alarmRepeat: ['none', 'daily', 'weekdays'].includes(args.alarmRepeat) ? args.alarmRepeat : 'none',
      });
      return {
        created: true,
        note: {
          id: note._id,
          title: note.title,
          reminderAt: note.reminderAt,
          alarmEnabled: note.alarmEnabled,
        },
      };
    }

    case 'get_weather': {
      try {
        return await fetchWeatherForCity(args.city);
      } catch (err) {
        return { error: err.message };
      }
    }

    case 'web_search': {
      try {
        return await performWebSearch(args.query, 5);
      } catch (err) {
        return { error: err.message };
      }
    }

    case 'request_sensitive_action_confirmation': {
      return {
        requiresConfirmation: true,
        actionType: args.actionType,
        summary: args.summary,
        instruction:
          'Inform the user clearly that this external or sensitive action requires their explicit confirmation before proceeding.',
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
};
