(() => {
  'use strict';

  const MODULE_ID = 'tavern_pocket';
  const CHAT_STATE_KEY = 'tavern_pocket_state';
  const ROOT_ID = 'tavern-pocket-root';
  const NAV_ENTRY_ID = 'tavern-pocket-nav-entry';
  const PROMPT_KEY = 'tavern_pocket_pending_events';
  const VERSION = '0.7.11';
  const IMAGE_TAG_PATTERN = /\[IMAGE\]([\s\S]*?)\[\/IMAGE\]/gi;
  const MAX_GALLERY_ITEMS = 60;
  const MAX_GALLERY_UPLOAD_BATCH = 4;
  const MAX_MEDIA_DATA_URL_LENGTH = 700_000;
  const MEDIA_UPLOAD_FOLDER = 'TavernPocket';
  const NAI_API_URL = 'https://image.novelai.net';
  const IMAGE_PROVIDER_DEFAULTS = {
    nai: { url: NAI_API_URL, model: 'nai-diffusion-4-5-full', models: [], size: '832x1216' },
    comfyui: { url: 'http://127.0.0.1:8188', model: '', models: [], size: '1024x1024' },
    banana: {
      url: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.1-flash-image',
      models: [],
      size: '1024x1024',
    },
    openai: { url: 'https://api.openai.com/v1', model: 'gpt-image-1', models: [], size: '1024x1024' },
    custom: { url: '', model: 'gpt-image-2', models: [], size: '1024x1024' },
  };

  const clone = (value) => {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  };

  const DEFAULT_RULES = [
    {
      id: 'presence-rule',
      name: '面对面通讯规则',
      enabled: true,
      content:
        '如果角色正在与 user 面对面交流，通常不要再给 user 发送即时通讯消息；但允许发布与当前活动有关的动态、照片或稍后才送达的信息。',
    },
    {
      id: 'knowledge-rule',
      name: '角色认知边界',
      enabled: true,
      content:
        '每个角色只能根据自己亲历、被告知或合理获知的内容行动，不得读取其他角色的私聊、秘密或旁白。',
    },
    {
      id: 'cooldown-rule',
      name: '消息冷却',
      enabled: true,
      content:
        '不要让所有角色每轮都主动联系 user。除非剧情非常紧急，同一角色连续两轮主动发送消息时应降低再次行动的概率。',
    },
    {
      id: 'dynamic-rule',
      name: '动态触发',
      enabled: true,
      content:
        '角色与 user 一起旅行、聚会、吃饭、庆祝或拍照时，可以发布动态、评论或生成照片；普通面对面交谈不必强行更新动态。',
    },
    {
      id: 'silence-rule',
      name: '允许无事发生',
      enabled: true,
      content:
        '如果没有自然、合理的手机行动，必须允许本轮不产生任何新消息、动态或图片，禁止为了热闹而强行输出。',
    },
    {
      id: 'reply-style-rule',
      name: '真实聊天表达',
      enabled: true,
      content:
        '即时通讯应符合角色平时的说话方式和当前情绪。允许短句、连续消息、表情包和延迟回复，但不要把正文旁白直接搬进聊天气泡。',
    },
    {
      id: 'group-rule',
      name: '群聊行动规则',
      enabled: true,
      content:
        '群聊中只有合理在线且知道相关信息的成员可以发言。旁观群聊里的角色不知道 user 能查看；系统拉群必须有明确的剧情动机。',
    },
    {
      id: 'profile-rule',
      name: '角色资料低频更新',
      enabled: true,
      content:
        '角色可以极低频率修改自己的公开 ID、签名、头像或背景墙，但只有在剧情出现明确契机时才更新。不得修改玩家给角色设置的备注。',
    },
    {
      id: 'sticker-rule',
      name: '表情包使用规则',
      enabled: true,
      content:
        '只有当表情包注释与角色语气、关系和当前对话自然匹配时才选择 stickerId。不要连续刷表情包，也不要使用角色不可能拥有的专属表情包。',
    },
    {
      id: 'friend-request-rule',
      name: '通讯关系与好友申请',
      enabled: true,
      content:
        '卡面设定不等于 user 的通讯录。未成为联系人的角色不能直接发消息；只有正文已经证明角色与 user 相识，并且角色此刻有合理动机建立手机联系时，才可以发起好友申请。不得因为角色出现在世界书、开场说明或名单中就添加好友。',
    },
  ];

  const DEFAULT_PRESET_LIBRARY = [
    {
      id: 'preset-set-default',
      name: '默认预设',
      rules: clone(DEFAULT_RULES),
    },
  ];

  const DEFAULT_REGEX_RULES = [
    {
      id: 'hide-think',
      name: '隐藏 think 思考内容',
      enabled: true,
      kind: 'replace',
      pattern: '<think>[\\s\\S]*?<\\/think>',
      flags: 'gi',
      replacement: '',
    },
    {
      id: 'fold-phone-context',
      name: '折叠并入正文的手机内容',
      enabled: true,
      kind: 'fold',
      pattern: '<phone_context>[\\s\\S]*?<\\/phone_context>',
      flags: 'gi',
      replacement: '📱 本轮手机内容',
    },
  ];

  const DEFAULT_IMAGE_WORLD_BOOK = {
    format: 'tavern-pocket-image-worldbook',
    version: 1,
    name: '酒馆小手机默认生图世界书',
    entries: [
      {
        id: 'identity-consistency',
        name: '角色外观一致性',
        enabled: true,
        content:
          '保持角色的发色、瞳色、年龄、体型、常用服装与既有人设一致。若人设没有说明，不要擅自增加明显伤疤、纹身或种族特征。',
      },
      {
        id: 'life-photo-style',
        name: '生活照片质感',
        enabled: true,
        content:
          '自拍、合照、旅行照和动态配图应像角色真实会拍摄并发布的生活照片，优先描述动作、镜头、光线、环境与氛围，避免每张都像摄影棚宣传照。',
      },
      {
        id: 'image-trigger',
        name: '值得记录才生图',
        enabled: true,
        content:
          '只有剧情出现值得记录的时刻、角色需要头像或背景墙、动态明确需要配图时才请求生图。普通对话允许完全不生成图片。',
      },
      {
        id: 'image-tag-format',
        name: '生图任务格式',
        enabled: true,
        content:
          '需要生图时，优先在 JSON 的 imageJobs 数组中输出 {"authorId":"角色ID","destination":"gallery或dynamic或avatar或background","prompt":"完整提示词"}；也兼容在 JSON 后输出完整 [IMAGE]...[/IMAGE] 标记。不需要时 imageJobs 必须为空。',
      },
      {
        id: 'image-prompt-example',
        name: '生图 Prompt 示例',
        enabled: true,
        content:
          '示例：[IMAGE]{"authorId":"角色ID","destination":"dynamic","prompt":"一张自然随手拍的生活照片，角色靠在傍晚便利店的玻璃窗边，半身构图，暖色店内灯光与微蓝暮色交叠，神情放松，衣着、发色和瞳色严格符合角色卡，手机摄影质感，轻微景深，无文字，无水印"}[/IMAGE]。实际输出时要根据剧情改写主体、动作、服装、环境、构图、光线和氛围，不能照抄示例。',
      },
    ],
  };

  const DEFAULT_GLOBAL_SETTINGS = {
    schemaVersion: 9,
    theme: 'midnight',
    accent: 'blue',
    visualStyle: 'classic',
    wallpaper: '',
    launcherVisible: true,
    windowPosition: {
      x: null,
      y: null,
    },
    launcherPosition: {
      x: null,
      y: null,
    },
    profile: {
      name: '{{user}}',
      id: '',
      signature: '',
      avatar: '',
    },
    contextTurns: 3,
    phoneApi: {
      enabled: false,
      transport: 'profile',
      profileId: '',
      url: '',
      model: '',
      models: [],
      temperature: 0.8,
      maxTokens: 4096,
      timeoutSeconds: 45,
      autoObserve: true,
      connected: false,
    },
    imageGeneration: {
      enabled: false,
      autoAfterStory: true,
      autoContactArt: true,
    },
    imageApi: {
      transport: 'builtin',
      url: '',
      model: 'gpt-image-2',
      models: [],
      timeoutSeconds: 20,
      connected: false,
      size: '1024x1024',
      negativePrompt: '',
      comfyWorkflow: '',
      naiSampler: 'k_euler',
      naiSteps: 28,
      providerSettings: clone(IMAGE_PROVIDER_DEFAULTS),
    },
    regexRules: clone(DEFAULT_REGEX_RULES),
    presets: clone(DEFAULT_RULES),
    presetLibrary: clone(DEFAULT_PRESET_LIBRARY),
    activePresetId: 'preset-set-default',
    imageWorldBook: clone(DEFAULT_IMAGE_WORLD_BOOK),
  };

  const DEFAULT_CHAT_STATE = {
    schemaVersion: 7,
    summaries: [
      {
        id: 'summary-1',
        title: '第一次总结摘要',
        text: '',
        updatedAt: '',
        source: 'manual',
      },
    ],
    contacts: [],
    groups: [],
    linkedCard: null,
    friendRequests: [],
    dismissedFriendRequestKeys: [],
    threads: {},
    drafts: {},
    commentDrafts: {},
    pendingLikes: [],
    feed: [],
    gallery: [],
    stickers: [],
    pendingEvents: [],
    deferredForPhone: [],
    processedStoryIds: [],
    runtime: {
      lastRunAt: '',
      lastError: '',
    },
  };

  let previewGlobalSettings = clone(DEFAULT_GLOBAL_SETTINGS);
  let previewChatState = clone(DEFAULT_CHAT_STATE);
  let clockTimer = null;
  let toastTimer = null;
  let apiStatusTimer = null;
  let navObserver = null;
  let resizeHandler = null;
  let coordinatorBusy = false;
  let cardImportBusy = false;
  let launcherDraggedRecently = false;
  let activeStoryKey = '';
  const queuedStoryPayloads = [];
  let documentKeydownHandler = null;
  const runtimeListeners = [];
  const apiRuntime = {
    phone: { phase: 'idle', message: '', startedAt: 0 },
    image: { phase: 'idle', message: '', startedAt: 0 },
  };

  const ui = {
    view: 'home',
    commTab: 'messages',
    activeContactId: null,
    activeGroupId: null,
    contactProfileId: null,
    search: '',
    feedComposerOpen: false,
    feedAuthorFilter: '',
    plusMenuOpen: false,
    messageMenuId: '',
    settingsOpen: '',
    galleryTab: 'ai',
    modal: null,
  };

  function getContext() {
    try {
      return window.SillyTavern?.getContext?.() ?? null;
    } catch (error) {
      console.warn(`[${MODULE_ID}] 暂时无法读取酒馆上下文。`, error);
      return null;
    }
  }

  function mergeDefaults(target, defaults) {
    if (!target || typeof target !== 'object' || Array.isArray(target)) return clone(defaults);

    for (const [key, defaultValue] of Object.entries(defaults)) {
      if (!Object.hasOwn(target, key)) {
        target[key] = clone(defaultValue);
      } else if (
        defaultValue &&
        typeof defaultValue === 'object' &&
        !Array.isArray(defaultValue) &&
        target[key] &&
        typeof target[key] === 'object' &&
        !Array.isArray(target[key])
      ) {
        mergeDefaults(target[key], defaultValue);
      }
    }

    return target;
  }

  function getGlobalSettings() {
    const context = getContext();
    if (!context?.extensionSettings) {
      previewGlobalSettings = migrateGlobalSettings(
        mergeDefaults(previewGlobalSettings, DEFAULT_GLOBAL_SETTINGS),
      );
      return previewGlobalSettings;
    }

    if (!context.extensionSettings[MODULE_ID]) {
      context.extensionSettings[MODULE_ID] = clone(DEFAULT_GLOBAL_SETTINGS);
    }

    context.extensionSettings[MODULE_ID] = migrateGlobalSettings(
      mergeDefaults(context.extensionSettings[MODULE_ID], DEFAULT_GLOBAL_SETTINGS),
    );
    return context.extensionSettings[MODULE_ID];
  }

  function getChatState() {
    const context = getContext();
    if (!context?.chatMetadata) {
      previewChatState = migrateChatState(mergeDefaults(previewChatState, DEFAULT_CHAT_STATE));
      return previewChatState;
    }

    if (!context.chatMetadata[CHAT_STATE_KEY]) {
      context.chatMetadata[CHAT_STATE_KEY] = clone(DEFAULT_CHAT_STATE);
    }

    const state = migrateChatState(
      mergeDefaults(context.chatMetadata[CHAT_STATE_KEY], DEFAULT_CHAT_STATE),
    );

    const oldNote = context.extensionSettings?.[MODULE_ID]?.note;
    if (!summaryText(state) && typeof oldNote === 'string' && oldNote.trim()) {
      state.summaries[0].text = oldNote;
      state.summaries[0].updatedAt = new Date().toISOString();
      state.summaries[0].source = 'migrated';
    }

    return state;
  }

  function migrateGlobalSettings(settings) {
    const previousSchemaVersion = Number(settings.schemaVersion) || 0;
    if (Number(settings.schemaVersion) < 3) {
      if (settings.imageApi?.enabled) settings.imageGeneration.enabled = true;
      if (typeof settings.imagePromptBook === 'string' && settings.imagePromptBook.trim()) {
        settings.imageWorldBook = clone(DEFAULT_IMAGE_WORLD_BOOK);
        settings.imageWorldBook.entries.unshift({
          id: 'legacy-image-prompt',
          name: '从 0.2.0 迁移的生图提示词',
          enabled: true,
          content: settings.imagePromptBook.trim(),
        });
      }
    }
    if (previousSchemaVersion < 9) {
      if (!settings.profile.name || settings.profile.name === '旅行者') settings.profile.name = '{{user}}';
      if (settings.profile.id === 'TP-10001') settings.profile.id = '';
      if (settings.profile.signature === '正在故事里旅行。') settings.profile.signature = '';
    }
    settings.phoneApi.maxTokens = Math.min(30000, Math.max(256, Number(settings.phoneApi.maxTokens) || 4096));
    settings.phoneApi.timeoutSeconds = Math.min(
      180,
      Math.max(10, Number(settings.phoneApi.timeoutSeconds) || 45),
    );
    settings.phoneApi.models ||= [];
    settings.imageApi.models ||= [];
    settings.imageApi.providerSettings ||= clone(IMAGE_PROVIDER_DEFAULTS);
    for (const [provider, defaults] of Object.entries(IMAGE_PROVIDER_DEFAULTS)) {
      settings.imageApi.providerSettings[provider] = mergeDefaults(
        settings.imageApi.providerSettings[provider],
        defaults,
      );
    }
    if (previousSchemaVersion < 8) {
      const transport = settings.imageApi.transport;
      const provider = settings.imageApi.providerSettings[transport];
      if (provider && transport !== 'nai') {
        provider.url = settings.imageApi.url || provider.url;
        provider.model = settings.imageApi.model || provider.model;
        provider.models = settings.imageApi.models || provider.models;
        provider.size = settings.imageApi.size || provider.size;
      }
      if (transport === 'nai') {
        provider.url = NAI_API_URL;
        if (String(settings.imageApi.model || '').startsWith('nai-')) provider.model = settings.imageApi.model;
      }
    }
    const activeImageProvider = settings.imageApi.providerSettings[settings.imageApi.transport];
    if (activeImageProvider) {
      if (settings.imageApi.transport === 'nai') activeImageProvider.url = NAI_API_URL;
      settings.imageApi.url = activeImageProvider.url;
      settings.imageApi.model = activeImageProvider.model;
      settings.imageApi.models = activeImageProvider.models;
      settings.imageApi.size = activeImageProvider.size;
    }
    settings.imageApi.timeoutSeconds = Math.min(
      180,
      Math.max(10, Number(settings.imageApi.timeoutSeconds) || 20),
    );
    settings.visualStyle ||= 'classic';
    settings.wallpaper ||= '';
    if (typeof settings.launcherVisible !== 'boolean') settings.launcherVisible = true;
    settings.windowPosition ||= { x: null, y: null };
    settings.launcherPosition ||= { x: null, y: null };
    if (previousSchemaVersion < 6 && Array.isArray(settings.presets) && settings.presets.length) {
      settings.presetLibrary = [
        {
          id: 'preset-set-default',
          name: '默认预设',
          rules: clone(settings.presets),
        },
      ];
      settings.activePresetId = 'preset-set-default';
    } else if (!Array.isArray(settings.presetLibrary) || !settings.presetLibrary.length) {
      settings.presetLibrary = [
        {
          id: 'preset-set-default',
          name: '默认预设',
          rules: clone(Array.isArray(settings.presets) && settings.presets.length ? settings.presets : DEFAULT_RULES),
        },
      ];
    }
    settings.presetLibrary = settings.presetLibrary
      .filter((item) => item && Array.isArray(item.rules))
      .map((item, index) => ({
        id: String(item.id || makeId(`preset-set-${index}`)),
        name: String(item.name || `预设 ${index + 1}`),
        rules: item.rules
          .filter((rule) => rule && rule.content)
          .map((rule, ruleIndex) => ({
            id: String(rule.id || makeId(`preset-${ruleIndex}`)),
            name: String(rule.name || `规则 ${ruleIndex + 1}`),
            enabled: rule.enabled !== false,
            content: String(rule.content),
          })),
      }));
    if (!settings.presetLibrary.length) settings.presetLibrary = clone(DEFAULT_PRESET_LIBRARY);
    if (previousSchemaVersion < 7) {
      const friendRule = DEFAULT_RULES.find((rule) => rule.id === 'friend-request-rule');
      for (const presetSet of settings.presetLibrary) {
        if (friendRule && !presetSet.rules.some((rule) => rule.id === friendRule.id)) {
          presetSet.rules.push(clone(friendRule));
        }
      }
    }
    if (!settings.presetLibrary.some((item) => item.id === settings.activePresetId)) {
      settings.activePresetId = settings.presetLibrary[0].id;
    }
    settings.presets = activePresetRules(settings);
    settings.schemaVersion = 9;
    return settings;
  }

  function activePresetSet(settings = getGlobalSettings()) {
    return (
      settings.presetLibrary?.find((item) => item.id === settings.activePresetId) ||
      settings.presetLibrary?.[0] ||
      null
    );
  }

  function activePresetRules(settings = getGlobalSettings()) {
    return activePresetSet(settings)?.rules || settings.presets || [];
  }

  function migrateChatState(state) {
    const previousSchemaVersion = Number(state.schemaVersion) || 0;
    if (Number(state.schemaVersion) < 5) {
      const seedIds = new Set(['shen-yan', 'lin-zhou', 'xu-cheng']);
      const seedGroupIds = new Set(['group-weekend', 'group-observer']);
      state.contacts = (state.contacts || []).filter((contact) => !seedIds.has(contact.id));
      state.groups = (state.groups || []).filter((group) => !seedGroupIds.has(group.id));
      for (const id of [...seedIds, ...seedGroupIds]) delete state.threads?.[id];
      state.feed = (state.feed || []).filter((item) => item.id !== 'feed-seed-1');
    }
    if (previousSchemaVersion < 6) {
      const removedIds = new Set(
        (state.contacts || [])
          .filter(
            (contact) =>
              contact.sourceCharacterId &&
              contact.characterCard &&
              !contact.importOrigin &&
              !state.threads?.[contact.id]?.messages?.length,
          )
          .map((contact) => contact.id),
      );
      for (const group of state.groups || []) {
        if (group.sourceCharacterId && !group.importOrigin && !state.threads?.[group.id]?.messages?.length) {
          removedIds.add(group.id);
        }
      }
      state.contacts = (state.contacts || []).filter((contact) => !removedIds.has(contact.id));
      state.groups = (state.groups || []).filter((group) => !removedIds.has(group.id));
      for (const id of removedIds) {
        delete state.threads?.[id];
        delete state.drafts?.[id];
      }
      for (const group of state.groups || []) {
        group.memberIds = (group.memberIds || []).filter((id) => !removedIds.has(id));
      }
    }
    if (!Array.isArray(state.summaries) || !state.summaries.length) {
      state.summaries = clone(DEFAULT_CHAT_STATE.summaries);
    }
    if (state.summary?.text && !state.summaries.some((item) => item.text)) {
      Object.assign(state.summaries[0], {
        text: state.summary.text,
        updatedAt: state.summary.updatedAt || '',
        source: state.summary.source || 'migrated',
      });
    }
    for (const contact of state.contacts || []) {
      contact.signature ||= '';
      contact.publicId ||= `ID-${String(contact.id || '').slice(-6).toUpperCase()}`;
      contact.remark ||= '';
      contact.avatar ||= '';
      contact.background ||= '';
      contact.backgroundStyle ||= 'aurora';
      contact.characterCard ||= null;
      contact.artStatus = mergeDefaults(contact.artStatus || {}, { avatar: '', background: '' });
      if (typeof contact.needsIdentityArt !== 'boolean') contact.needsIdentityArt = !contact.avatar;
    }
    state.groups ||= [];
    state.linkedCard ||= null;
    state.friendRequests ||= [];
    state.dismissedFriendRequestKeys ||= [];
    state.pendingLikes ||= [];
    state.stickers ||= [];
    state.deferredForPhone ||= [];
    for (const item of state.gallery || []) item.source ||= 'ai';
    state.schemaVersion = 7;
    return state;
  }

  function summaryText(state = getChatState()) {
    return (state.summaries || [])
      .map((item) => String(item.text || '').trim())
      .filter(Boolean)
      .join('\n\n');
  }

  function saveGlobalSettings() {
    getContext()?.saveSettingsDebounced?.();
  }

  function saveChatState() {
    const context = getContext();
    context?.saveMetadataDebounced?.();
    if (!context?.saveMetadataDebounced) context?.saveMetadata?.();
  }

  function getSessionSecret(kind) {
    try {
      return sessionStorage.getItem(`${MODULE_ID}:${kind}:key`) || '';
    } catch {
      return '';
    }
  }

  function setSessionSecret(kind, value) {
    try {
      if (value) sessionStorage.setItem(`${MODULE_ID}:${kind}:key`, value);
      else sessionStorage.removeItem(`${MODULE_ID}:${kind}:key`);
    } catch {
      // Session storage may be unavailable in restrictive browser modes.
    }
  }

  function imageSecretKind(transport = getGlobalSettings().imageApi.transport) {
    const kind = `image:${transport}`;
    const legacySecret = getSessionSecret('image');
    if (legacySecret && !getSessionSecret(kind)) {
      setSessionSecret(kind, legacySecret);
      setSessionSecret('image', '');
    }
    return kind;
  }

  function syncActiveImageProvider(settings = getGlobalSettings().imageApi) {
    const provider = settings.providerSettings?.[settings.transport];
    if (!provider) return;
    provider.url = settings.transport === 'nai' ? NAI_API_URL : settings.url;
    provider.model = settings.model;
    provider.models = settings.models || [];
    provider.size = settings.size;
  }

  function activateImageProvider(settings, transport) {
    syncActiveImageProvider(settings);
    settings.transport = transport;
    const provider = settings.providerSettings?.[transport];
    if (!provider) return;
    settings.url = transport === 'nai' ? NAI_API_URL : provider.url;
    settings.model = provider.model;
    settings.models = provider.models || [];
    settings.size = provider.size;
  }

  function captureSecretInput(root, kind) {
    const input = root?.querySelector(`[data-tp-api-secret="${kind}"]`);
    if (!(input instanceof HTMLInputElement)) return;
    const value = input.value.trim();
    if (!value) return;
    setSessionSecret(kind, value);
    input.value = '';
    input.dataset.tpSecretSaved = 'true';
  }

  function setPath(target, path, value) {
    const keys = path.split('.');
    let cursor = target;
    for (const key of keys.slice(0, -1)) {
      if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
      cursor = cursor[key];
    }
    cursor[keys.at(-1)] = value;
  }

  function getPath(target, path) {
    return path.split('.').reduce((value, key) => value?.[key], target);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replaceAll('`', '&#096;');
  }

  function makeId(prefix = 'item') {
    if (crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function galleryCapacity(state = getChatState()) {
    return Math.max(0, MAX_GALLERY_ITEMS - (state.gallery?.length || 0));
  }

  function isEmbeddedImage(value) {
    return /^data:image\/[a-z0-9.+-]+;base64,/i.test(String(value || ''));
  }

  async function persistImageUrl(value, label = 'image') {
    const url = String(value || '').trim();
    if (!isEmbeddedImage(url)) return url;
    if (!getContext()) {
      if (url.length > MAX_MEDIA_DATA_URL_LENGTH * 1.5) {
        throw new Error('图片体积过大，请降低尺寸后重试。');
      }
      return url;
    }
    const match = url.match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/is);
    if (!match) throw new Error('图片数据格式无法识别。');
    const extension = ({ jpeg: 'jpg', 'svg+xml': 'svg' })[match[1].toLowerCase()] || match[1].toLowerCase();
    try {
      const { saveBase64AsFile } = await import('/scripts/utils.js');
      const fileName = `${String(label || 'image').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40)}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      return await saveBase64AsFile(match[2], MEDIA_UPLOAD_FOLDER, fileName, extension);
    } catch (error) {
      throw new Error(`图片无法保存到酒馆文件目录：${error?.message || error}`);
    }
  }

  async function migrateEmbeddedMedia(root) {
    if (!getContext()) return;
    const settings = getGlobalSettings();
    const state = getChatState();
    const cache = new Map();
    let changedGlobal = false;
    let changedChat = false;
    let failures = 0;
    const convert = async (value, label) => {
      if (!isEmbeddedImage(value)) return value;
      if (cache.has(value)) return cache.get(value);
      try {
        const saved = await persistImageUrl(value, label);
        cache.set(value, saved);
        return saved;
      } catch (error) {
        failures += 1;
        console.error(`[${MODULE_ID}] 迁移内嵌图片失败。`, error);
        return value;
      }
    };
    for (const key of ['avatar', 'wallpaper']) {
      const next = await convert(settings.profile?.[key] ?? settings[key], `profile_${key}`);
      if (key === 'avatar' && next !== settings.profile?.avatar) {
        settings.profile.avatar = next;
        changedGlobal = true;
      } else if (key === 'wallpaper' && next !== settings.wallpaper) {
        settings.wallpaper = next;
        changedGlobal = true;
      }
    }
    for (const contact of [...(state.contacts || []), ...(state.groups || [])]) {
      for (const key of ['avatar', 'background']) {
        const next = await convert(contact[key], `${contact.id}_${key}`);
        if (next !== contact[key]) {
          contact[key] = next;
          changedChat = true;
        }
      }
    }
    for (const item of state.gallery || []) {
      const next = await convert(item.url, `gallery_${item.id}`);
      if (next !== item.url) {
        item.url = next;
        changedChat = true;
      }
    }
    for (const sticker of state.stickers || []) {
      const next = await convert(sticker.url, `sticker_${sticker.id}`);
      if (next !== sticker.url) {
        sticker.url = next;
        changedChat = true;
      }
    }
    for (const feed of state.feed || []) {
      feed.images = await Promise.all(
        (feed.images || []).map(async (image, index) => {
          if (typeof image === 'string') {
            const next = await convert(image, `feed_${feed.id}_${index}`);
            if (next !== image) changedChat = true;
            return next;
          }
          const next = await convert(image?.url, `feed_${feed.id}_${index}`);
          if (next !== image?.url) {
            image.url = next;
            changedChat = true;
          }
          return image;
        }),
      );
    }
    if (changedGlobal) saveGlobalSettings();
    if (changedChat) saveChatState();
    if (changedGlobal || changedChat) render(root);
    if (failures) showToast(root, `${failures} 张旧图片未能迁移到酒馆文件目录`, 'error');
  }

  function nowTime() {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  }

  function nowLabel() {
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  }

  function apiStatusText(kind, connected = false) {
    const runtime = apiRuntime[kind];
    if (['loading', 'testing', 'connecting'].includes(runtime.phase)) {
      const seconds = Math.max(0, Math.floor((Date.now() - runtime.startedAt) / 1000));
      return `${runtime.message || '连接中…'} ${seconds} 秒`;
    }
    if (runtime.message) return runtime.message;
    return connected ? '已连接' : '未连接';
  }

  function apiStatusMarkup(kind, connected = false) {
    const runtime = apiRuntime[kind];
    const phase =
      runtime.phase === 'idle' && connected ? 'connected' : runtime.phase === 'idle' ? 'idle' : runtime.phase;
    return `<span class="tp-api-status is-${escapeAttribute(phase)}" data-tp-api-status="${escapeAttribute(
      kind,
    )}"><i aria-hidden="true"></i><b>${escapeHtml(apiStatusText(kind, connected))}</b></span>`;
  }

  function refreshApiStatus(root) {
    for (const [kind, runtime] of Object.entries(apiRuntime)) {
      const element = root?.querySelector(`[data-tp-api-status="${kind}"] b`);
      if (!element) continue;
      const connected =
        kind === 'phone'
          ? Boolean(getGlobalSettings().phoneApi.connected)
          : Boolean(getGlobalSettings().imageApi.connected);
      element.textContent = apiStatusText(kind, connected);
      if (!['loading', 'testing', 'connecting'].includes(runtime.phase)) continue;
    }
  }

  function setApiStatus(root, kind, phase, message = '') {
    apiRuntime[kind] = {
      phase,
      message,
      startedAt: ['loading', 'testing', 'connecting'].includes(phase) ? Date.now() : 0,
    };
    window.clearInterval(apiStatusTimer);
    apiStatusTimer = null;
    if (Object.values(apiRuntime).some((item) => ['loading', 'testing', 'connecting'].includes(item.phase))) {
      apiStatusTimer = window.setInterval(() => refreshApiStatus(root), 1000);
    }
    render(root);
  }

  function applyRegexRules(text) {
    let output = String(text ?? '');
    for (const rule of getGlobalSettings().regexRules) {
      if (!rule.enabled || rule.kind !== 'replace' || !rule.pattern) continue;
      try {
        output = output.replace(new RegExp(rule.pattern, rule.flags || 'g'), rule.replacement || '');
      } catch (error) {
        console.warn(`[${MODULE_ID}] 已跳过无效正则：${rule.name}`, error);
      }
    }
    return output.trim();
  }

  function isPhoneFoldEnabled() {
    return getGlobalSettings().regexRules.some((rule) => rule.enabled && rule.kind === 'fold');
  }

  function contactById(id) {
    return getChatState().contacts.find((contact) => contact.id === id) || null;
  }

  function profileDisplayName(profile = getGlobalSettings().profile) {
    const name = String(profile?.name || '{{user}}');
    return name === '{{user}}' ? getContext()?.name1 || name : name;
  }

  function profileAvatarMarkup(profile, size = 'large') {
    const name = profileDisplayName(profile);
    const content = profile.avatar
      ? `<img src="${escapeAttribute(profile.avatar)}" alt="" />`
      : `<span>${escapeHtml(name === '{{user}}' ? '我' : name.slice(0, 1))}</span>`;
    return `<span class="tp-avatar tp-avatar--${size} tp-avatar--profile">${content}</span>`;
  }

  function contactAvatarMarkup(contact, size = 'medium') {
    const style = `--tp-avatar-color:${escapeAttribute(contact?.color || '#5577aa')}`;
    const content = contact?.avatar
      ? `<img src="${escapeAttribute(contact.avatar)}" alt="" />`
      : `<span>${escapeHtml(contact?.initial || contact?.name?.slice(0, 1) || '?')}</span>`;
    return `<span class="tp-avatar tp-avatar--${size}" style="${style}">${content}</span>`;
  }

  function groupById(id) {
    return getChatState().groups.find((group) => group.id === id) || null;
  }

  function groupAvatarMarkup(group, size = 'medium') {
    return contactAvatarMarkup(group, size);
  }

  function contactName(id) {
    if (id === 'user') return profileDisplayName();
    return contactById(id)?.name || groupById(id)?.name || '未知角色';
  }

  function contactDisplayName(contact) {
    return contact?.remark?.trim() || contact?.name || '未知角色';
  }

  function groupMemberSummary(group) {
    const names = (group?.memberIds || [])
      .map((id) => contactById(id)?.name)
      .filter(Boolean);
    if (!names.length) return '暂无成员';
    return `${names.slice(0, 3).join('、')}${names.length > 3 ? '…' : ''}`;
  }

  function collectCharacterBookEntries(character) {
    const candidates = [
      character?.character_book?.entries,
      character?.characterBook?.entries,
      character?.data?.character_book?.entries,
      character?.data?.characterBook?.entries,
      character?.world_info?.entries,
      character?.worldInfo?.entries,
      character?.data?.extensions?.world_info?.entries,
      character?.data?.extensions?.worldInfo?.entries,
    ];
    const source = candidates.find(Array.isArray) || [];
    return source
      .filter((entry) => entry && (entry.content || entry.name || entry.comment || entry.key))
      .slice(0, 240)
      .map((entry, index) => ({
        id: String(entry.id ?? entry.uid ?? index),
        name: String(
          entry.name ||
            entry.comment ||
            (Array.isArray(entry.key) ? entry.key[0] : entry.key) ||
            `条目 ${index + 1}`,
        )
          .trim()
          .slice(0, 120),
        keys: (Array.isArray(entry.key) ? entry.key : [entry.key])
          .filter(Boolean)
          .map((key) => String(key).trim().slice(0, 80))
          .slice(0, 8),
        content: String(entry.content || '').trim().slice(0, 8000),
      }));
  }

  function currentCharacterCard(includeFull = false) {
    const context = getContext();
    const character =
      context?.characters?.[context.characterId] ||
      context?.character ||
      null;
    if (!character) {
      return {
        available: false,
        sourceId: '',
        name: context?.name2 || '当前角色卡',
        description: '当前页面还没有读取到可导入的 SillyTavern 角色卡。',
        personality: '',
        scenario: '',
      };
    }
    const clip = (value, max = 12000) => String(value || '').trim().slice(0, max);
    const card = {
      available: true,
      sourceId: String(character.avatar || character.data?.avatar || character.name || ''),
      name: clip(character.name || context?.name2 || '当前角色卡', 120),
      description: clip(character.description),
      personality: clip(character.personality),
      scenario: clip(character.scenario),
    };
    if (includeFull) {
      Object.assign(card, {
        firstMessage: clip(character.first_mes || character.firstMessage),
        exampleMessages: clip(character.mes_example || character.exampleMessages),
        creatorNotes: clip(character.creator_notes || character.creatorNotes),
        systemPrompt: clip(character.system_prompt || character.systemPrompt),
        postHistoryInstructions: clip(
          character.post_history_instructions || character.postHistoryInstructions,
        ),
        worldBookEntries: collectCharacterBookEntries(character),
      });
    }
    return card;
  }

  function characterCardSummary(card = currentCharacterCard()) {
    const source =
      card.personality ||
      card.description ||
      card.scenario ||
      (card.available ? '卡面已读取，可以识别人物并加入通讯录。' : '请先在 SillyTavern 中打开一张卡面。');
    return String(source).replace(/\s+/g, ' ').trim().slice(0, 96);
  }

  function imageWorldBookText(book = getGlobalSettings().imageWorldBook) {
    return (book?.entries || [])
      .filter((entry) => entry.enabled !== false)
      .map((entry) => `【${entry.name || '未命名规则'}】\n${String(entry.content || '').trim()}`)
      .join('\n\n');
  }

  function imageWorldBookFromText(text, previous = getGlobalSettings().imageWorldBook) {
    const source = String(text || '').trim();
    if (!source) throw new Error('生图世界书内容不能为空');
    const sections = [];
    let current = null;
    for (const line of source.split(/\r?\n/)) {
      const heading = line.match(/^\s*【(.+?)】\s*$/);
      if (heading) {
        if (current?.content.trim()) sections.push(current);
        current = { name: heading[1].trim(), content: '' };
      } else {
        current ||= { name: '生图规则', content: '' };
        current.content += `${current.content ? '\n' : ''}${line}`;
      }
    }
    if (current?.content.trim()) sections.push(current);
    return {
      format: 'tavern-pocket-image-worldbook',
      version: Number(previous?.version) || 1,
      name: String(previous?.name || '酒馆小手机生图世界书'),
      entries: sections.map((entry, index) => ({
        id: previous?.entries?.[index]?.id || makeId(`image-rule-${index}`),
        name: entry.name,
        enabled: true,
        content: entry.content.trim(),
      })),
    };
  }

  function stickerById(id) {
    return getChatState().stickers.find((item) => item.id === id) || null;
  }

  function iconMarkup(name) {
    const icons = {
      communication: '●',
      summary: '≡',
      gallery: '▧',
      about: '⚙',
      message: '••',
      contacts: '♙',
      dynamic: '◔',
      search: '⌕',
      add: '+',
      back: '‹',
      send: '➤',
      image: '▧',
      appearance: '✦',
      group: '♟',
      upload: '↑',
      recall: '↶',
      like: '♡',
      sticker: '☺',
      import: '⇩',
      export: '⇧',
      save: '✓',
      wallpaper: '▦',
      shuffle: '⤨',
    };
    return `<span aria-hidden="true">${icons[name] || '•'}</span>`;
  }

  function pocketIconMarkup(className = '') {
    return `
      <svg class="tp-pocket-icon ${escapeAttribute(className)}" viewBox="0 0 48 48" aria-hidden="true">
        <path d="M9 15.5C9 10.8 12.8 7 17.5 7h13C35.2 7 39 10.8 39 15.5v9C39 29.2 35.2 33 30.5 33H22l-8.5 6 .9-7.4A8.5 8.5 0 0 1 9 23.7z"></path>
        <circle cx="18" cy="20" r="1.7"></circle>
        <circle cx="24" cy="20" r="1.7"></circle>
        <circle cx="30" cy="20" r="1.7"></circle>
        <path d="m35.5 6 .9 2.3L39 9.2l-2.6.9-.9 2.4-.9-2.4-2.6-.9 2.6-.9z"></path>
      </svg>
    `;
  }

  function createRootMarkup() {
    return `
      <div id="${ROOT_ID}" class="tp-root" data-tp-theme="midnight" data-tp-accent="blue">
        <button class="tp-launcher" type="button" data-tp-action="open" aria-label="打开酒馆小手机">
          <span class="tp-launcher__pulse" aria-hidden="true"></span>
          ${pocketIconMarkup('tp-launcher__phone')}
        </button>

        <button class="tp-backdrop" type="button" data-tp-action="close" aria-label="关闭酒馆小手机"></button>

        <section class="tp-phone" role="dialog" aria-modal="true" aria-label="酒馆小手机" aria-hidden="true">
          <div class="tp-phone__frame">
            <div class="tp-status-bar">
              <time data-tp-clock>--:--</time>
              <span class="tp-status-bar__island" aria-hidden="true"></span>
              <div class="tp-status-bar__signals" aria-label="模拟手机状态">
                <span>▥</span><span>⌁</span><span>▰</span>
                <button type="button" data-tp-action="close" aria-label="关闭小手机">×</button>
              </div>
            </div>
            <div class="tp-stage" data-tp-stage></div>
            <button class="tp-home-indicator" type="button" data-tp-action="home" aria-label="返回小手机主页">
              <span></span>
            </button>
          </div>
        </section>

        <dialog class="tp-modal" data-tp-modal>
          <div data-tp-modal-body></div>
        </dialog>
        <div class="tp-toast" data-tp-toast role="status" aria-live="polite"></div>
      </div>
    `;
  }

  function genericHeader(title, subtitle = '') {
    return `
      <header class="tp-page-header">
        <button class="tp-round-button" type="button" data-tp-action="home" aria-label="返回主页">${iconMarkup(
          'back',
        )}</button>
        <div>
          <h2>${escapeHtml(title)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <span class="tp-page-header__spacer"></span>
      </header>
    `;
  }

  function homeMarkup() {
    const state = getChatState();
    const count = notificationCount();
    const character = currentCharacterCard();
    const isLinked =
      Boolean(state.linkedCard?.sourceId) &&
      Boolean(character.sourceId) &&
      state.linkedCard.sourceId === character.sourceId;
    return `
      <section class="tp-screen tp-home-screen">
        <header class="tp-home-header">
          <strong>小手机</strong>
          <span class="tp-home-header__date">${escapeHtml(
            new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(new Date()),
          )}</span>
        </header>

        <section class="tp-character-card">
          <span class="tp-character-card__mark">卡面</span>
          <div>
            <strong>${escapeHtml(character.name)}</strong>
            <p>${escapeHtml(characterCardSummary(character))}</p>
          </div>
          <div class="tp-character-card__footer">
            <small>${escapeHtml(
              isLinked
                ? `已连接 · ${state.linkedCard.worldBookEntries?.length || 0} 条世界书设定`
                : character.available
                  ? [character.personality ? '含性格设定' : '', character.scenario ? '含场景设定' : '']
                      .filter(Boolean)
                      .join(' · ') || '已读取基础资料'
                : '打开卡面后即可读取',
            )}</small>
            <button type="button" data-tp-action="import-current-character" ${
              character.available && !cardImportBusy ? '' : 'disabled'
            }>${
              cardImportBusy
                ? '正在连接…'
                : character.available
                  ? isLinked
                    ? '重新连接卡面'
                    : '连接卡面'
                  : '未读取到卡面'
            }</button>
          </div>
        </section>

        <div class="tp-app-grid">
          <button class="tp-app-card tp-app-card--communication" type="button" data-tp-action="open-app" data-tp-app="communication" aria-label="通讯">
            <span class="tp-app-card__icon">${iconMarkup('communication')}</span>
            <strong>通讯</strong>
            ${count ? `<b class="tp-badge">${count}</b>` : ''}
          </button>
          <button class="tp-app-card" type="button" data-tp-action="open-app" data-tp-app="summary" aria-label="小总结">
            <span class="tp-app-card__icon tp-app-card__icon--amber">${iconMarkup('summary')}</span>
            <strong>小总结</strong>
          </button>
          <button class="tp-app-card" type="button" data-tp-action="open-app" data-tp-app="gallery" aria-label="相册">
            <span class="tp-app-card__icon tp-app-card__icon--rose">${iconMarkup('gallery')}</span>
            <strong>相册</strong>
          </button>
          <button class="tp-app-card" type="button" data-tp-action="open-app" data-tp-app="about" aria-label="关于">
            <span class="tp-app-card__icon tp-app-card__icon--slate">${iconMarkup('about')}</span>
            <strong>关于</strong>
          </button>
        </div>

        <p class="tp-home-hint">${state.gallery.length ? `相册里有 ${state.gallery.length} 张内容` : '点击 App 图标进入'}</p>
      </section>
    `;
  }

  function communicationHeaderMarkup() {
    const profile = getGlobalSettings().profile;
    return `
      <header class="tp-comm-header">
        <button class="tp-round-button tp-comm-exit" type="button" data-tp-action="home" aria-label="退出通讯">${iconMarkup(
          'back',
        )}</button>
        <button class="tp-profile-chip tp-profile-chip--comm" type="button" data-tp-action="edit-profile">
          ${profileAvatarMarkup(profile, 'medium')}
          <span>
            <strong>${escapeHtml(profileDisplayName(profile))}</strong>
            <small>${escapeHtml([profile.id, profile.signature].filter(Boolean).join(' · ') || '编辑个人资料')} ›</small>
          </span>
        </button>
        <button class="tp-comm-add" type="button" data-tp-action="toggle-plus-menu" aria-label="新增">${iconMarkup(
          'add',
        )}</button>
        ${
          ui.plusMenuOpen
            ? `<div class="tp-plus-menu">
                <button type="button" data-tp-action="add-contact">${iconMarkup('contacts')}<span>新增联系人</span></button>
                <button type="button" data-tp-action="add-group">${iconMarkup('group')}<span>新增群聊</span></button>
              </div>`
            : ''
        }
      </header>
    `;
  }

  function friendRequestMarkup(request) {
    return `
      <article class="tp-friend-request">
        ${contactAvatarMarkup(
          {
            name: request.name,
            initial: request.name?.slice(0, 1),
            avatar: request.avatar || '',
            color: request.color || '#a8c8c0',
          },
          'medium',
        )}
        <span>
          <strong>${escapeHtml(request.name || '未知角色')}</strong>
          <small>${escapeHtml(request.reason || '申请添加你为好友')}</small>
        </span>
        <div>
          <button type="button" data-tp-action="reject-friend-request" data-tp-friend-request-id="${escapeAttribute(
            request.id,
          )}">拒绝</button>
          <button type="button" data-tp-action="accept-friend-request" data-tp-friend-request-id="${escapeAttribute(
            request.id,
          )}">通过</button>
        </div>
      </article>
    `;
  }

  function messageListMarkup() {
    const state = getChatState();
    const query = ui.search.trim().toLowerCase();
    const requests = (state.friendRequests || []).filter(
      (request) =>
        !query ||
        `${request.name || ''} ${request.reason || ''} ${request.publicId || ''}`
          .toLowerCase()
          .includes(query),
    );
    const contacts = state.contacts.filter((contact) => {
      const thread = state.threads[contact.id]?.messages || [];
      const lastText = thread.at(-1)?.text || '';
      return (
        !query ||
        `${contact.name} ${contact.remark || ''} ${contact.publicId || ''} ${contact.signature} ${lastText}`
          .toLowerCase()
          .includes(query)
      );
    });
    const groups = state.groups.filter((group) => {
      const thread = state.threads[group.id]?.messages || [];
      return !query || `${group.name} ${thread.at(-1)?.text || ''}`.toLowerCase().includes(query);
    });

    if (!contacts.length && !groups.length && !requests.length) {
      const isEmpty = !state.contacts.length && !state.groups.length && !state.friendRequests.length;
      return `<div class="tp-empty"><span>${isEmpty ? '＋' : '⌕'}</span><strong>${
        isEmpty ? '通讯录还是空的' : '没有找到会话'
      }</strong><p>${isEmpty ? '先在主页连接卡面，再手动新增联系人，或等待剧情中出现好友申请。' : '换一个名字或关键词试试。'}</p>${
        isEmpty
          ? '<button class="tp-secondary-button tp-compact-button" type="button" data-tp-action="import-current-character">连接当前卡面</button>'
          : ''
      }</div>`;
    }

    return `
      ${
        requests.length
          ? `<section class="tp-friend-requests"><div class="tp-section-label">新的朋友 · ${requests.length}</div>${requests
              .map(friendRequestMarkup)
              .join('')}</section>`
          : ''
      }
      <div class="tp-chat-list">
        ${contacts
          .map((contact) => {
            const messages = state.threads[contact.id]?.messages || [];
            const last = messages.at(-1);
            const draftCount = messages.filter((message) =>
              ['queued', 'draft', 'recall-queued'].includes(message.status),
            ).length;
            return `
              <button class="tp-chat-row" type="button" data-tp-action="open-thread" data-tp-contact-id="${escapeAttribute(
                 contact.id,
               )}">
                ${contactAvatarMarkup(contact, 'medium')}
                <span class="tp-chat-row__content">
                  <span class="tp-chat-row__top">
                    <strong>${escapeHtml(contactDisplayName(contact))}</strong>
                    <time>${escapeHtml(last?.time || '')}</time>
                  </span>
                  <span class="tp-chat-row__preview">
                    ${escapeHtml(applyRegexRules(last?.text || '还没有消息'))}
                  </span>
                </span>
                ${draftCount ? `<b class="tp-badge tp-badge--draft">${draftCount}</b>` : ''}
              </button>
            `;
          })
          .join('')}
        ${groups
          .map((group) => {
            const messages = state.threads[group.id]?.messages || [];
            const last = messages.at(-1);
            const queued = messages.filter((message) => message.status === 'queued').length;
            return `
              <button class="tp-chat-row" type="button" data-tp-action="open-group-thread" data-tp-group-id="${escapeAttribute(
                group.id,
              )}">
                ${groupAvatarMarkup(group, 'medium')}
                <span class="tp-chat-row__content">
                  <span class="tp-chat-row__top"><strong>${escapeHtml(group.name)}</strong><time>${escapeHtml(
                    last?.time || '',
                  )}</time></span>
                  <span class="tp-chat-row__preview">${group.type === 'observer' ? '【旁观】' : ''}${escapeHtml(
                    applyRegexRules(last?.text || '还没有消息'),
                  )}</span>
                </span>
                ${queued ? `<b class="tp-badge tp-badge--draft">${queued}</b>` : ''}
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function contactsMarkup() {
    const state = getChatState();
    const query = ui.search.trim().toLowerCase();
    const contacts = state.contacts.filter((contact) =>
      !query
        ? true
        : `${contact.name} ${contact.remark || ''} ${contact.publicId || ''} ${contact.signature}`
            .toLowerCase()
            .includes(query),
    );
    const groups = state.groups.filter((group) =>
      !query ? true : `${group.name} ${group.signature}`.toLowerCase().includes(query),
    );
    const emptyContacts =
      !contacts.length && !query
        ? `<div class="tp-empty tp-empty--compact"><span>＋</span><strong>还没有联系人</strong><p>连接卡面不会自动加人。请点击右上角“＋”手动添加，或等待剧情中的好友申请。</p><button class="tp-secondary-button tp-compact-button" type="button" data-tp-action="import-current-character">连接当前卡面</button></div>`
        : '';
    const emptyGroups =
      !groups.length && !query
        ? '<p class="tp-empty-line">还没有群聊，点击右上角“＋”可以创建。</p>'
        : '';
    return `
      <div class="tp-section-label">联系人 · ${contacts.length}</div>
      <div class="tp-contact-list">
        ${emptyContacts}
        ${contacts
          .map(
            (contact) => `
              <article class="tp-contact-row">
                <button class="tp-contact-main" type="button" data-tp-action="open-contact-home" data-tp-contact-id="${escapeAttribute(
                  contact.id,
                )}" aria-label="查看 ${escapeAttribute(contactDisplayName(contact))} 的主页">
                  ${contactAvatarMarkup(contact, 'medium')}
                  <span><strong>${escapeHtml(contactDisplayName(contact))}</strong><small>${escapeHtml(
                    `${contact.publicId || '未设置 ID'}${contact.remark ? ` · 本名 ${contact.name}` : ''}`,
                  )}</small></span>
                </button>
                <button class="tp-contact-message" type="button" data-tp-action="open-thread" data-tp-contact-id="${escapeAttribute(
                  contact.id,
                )}" aria-label="给 ${escapeAttribute(contactDisplayName(contact))} 发消息">${iconMarkup(
                  'message',
                )}<span>消息</span></button>
              </article>
            `,
          )
          .join('')}
      </div>
      <div class="tp-section-label">群聊 · ${groups.length}</div>
      <div class="tp-contact-list">
        ${emptyGroups}
        ${groups
          .map(
            (group) => `
              <button class="tp-contact-row tp-contact-row--group" type="button" data-tp-action="open-group-thread" data-tp-group-id="${escapeAttribute(
                group.id,
              )}">
                ${groupAvatarMarkup(group, 'medium')}
                <span><strong>${escapeHtml(group.name)}</strong><small>${
                  group.type === 'observer'
                    ? `旁观 · ${escapeHtml(groupMemberSummary(group))}`
                    : escapeHtml(groupMemberSummary(group))
                }</small></span>
              </button>
            `,
          )
          .join('')}
      </div>
    `;
  }

  function feedMediaMarkup(item) {
    const media = Array.isArray(item.images) ? item.images : [];
    if (!media.length) return '';
    return `<div class="tp-feed-images">${media
      .map((image) => {
        const entry = typeof image === 'string' ? { url: image, prompt: '', status: 'ready' } : image;
        return entry.url
          ? `<img src="${escapeAttribute(entry.url)}" alt="${escapeAttribute(entry.prompt || '动态图片')}" />`
          : `<div class="tp-image-placeholder"><span>${iconMarkup('image')}</span><p>${escapeHtml(
              entry.prompt || '图片内容等待生成',
            )}</p></div>`;
      })
      .join('')}</div>`;
  }

  function feedMarkup() {
    const state = getChatState();
    const profile = getGlobalSettings().profile;
    const feedItems = ui.feedAuthorFilter
      ? state.feed.filter((item) => item.authorId === ui.feedAuthorFilter)
      : state.feed;
    return `
      <div class="tp-feed-toolbar">
        <p><strong>${ui.feedAuthorFilter ? `${escapeHtml(contactName(ui.feedAuthorFilter))}的动态` : '好友动态'}</strong><small>点赞、评论和发布内容会先汇总到底部，由你选择处理方式</small></p>
        ${
          ui.feedAuthorFilter
            ? '<button class="tp-small-button" type="button" data-tp-action="clear-feed-filter">全部</button>'
            : ''
        }
        <button class="tp-small-button" type="button" data-tp-action="toggle-feed-composer">发布</button>
      </div>
      ${
        ui.feedComposerOpen
          ? `
            <div class="tp-feed-composer">
              <textarea data-tp-feed-draft maxlength="500" placeholder="这一刻想分享什么？">${escapeHtml(
                state.feedDraft || '',
              )}</textarea>
              <div><span>发送后会进入统一队列</span><button type="button" data-tp-action="stage-post">发送</button></div>
            </div>
          `
          : ''
      }
      <div class="tp-feed">
        ${feedItems
          .map((item) => {
            const author = item.authorId === 'user' ? profile : contactById(item.authorId);
            const isUser = item.authorId === 'user';
            return `
              <article class="tp-feed-card ${
                item.status === 'queued' || item.status === 'draft' ? 'is-draft' : ''
              }">
                <header>
                  ${isUser ? profileAvatarMarkup(profile, 'small') : contactAvatarMarkup(author, 'small')}
                  <span><strong>${escapeHtml(author?.name || '未知角色')}</strong><small>${escapeHtml(
                    item.time,
                  )}${item.status === 'queued' || item.status === 'draft' ? ' · 待发送' : ''}</small></span>
                </header>
                <p>${escapeHtml(applyRegexRules(item.text))}</p>
                ${feedMediaMarkup(item)}
                <footer>
                  <button type="button" class="${item.likes?.includes('user') ? 'is-active' : ''}" data-tp-action="toggle-like" data-tp-feed-id="${escapeAttribute(
                    item.id,
                  )}">♡ ${item.likes?.length || 0}</button>
                  <span>◌ ${item.comments?.length || 0}</span>
                </footer>
                ${
                  item.comments?.length
                    ? `<div class="tp-comments">${item.comments
                        .map((comment) => {
                          const commenter =
                            comment.authorId === 'user' ? profile : contactById(comment.authorId);
                          return `<p><strong>${escapeHtml(commenter?.name || '未知')}：</strong>${escapeHtml(
                            applyRegexRules(comment.text),
                          )}</p>`;
                        })
                        .join('')}</div>`
                    : ''
                }
                <div class="tp-comment-box">
                  <input data-tp-comment-draft="${escapeAttribute(item.id)}" value="${escapeAttribute(
                    state.commentDrafts[item.id] || '',
                  )}" placeholder="写一条评论…" />
                  <button type="button" data-tp-action="stage-comment" data-tp-feed-id="${escapeAttribute(
                    item.id,
                  )}">评论</button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function batchCount() {
    const state = getChatState();
    const messages = Object.values(state.threads).flatMap((thread) =>
      thread.messages.filter(
        (message) => message.author === 'user' && ['queued', 'draft', 'recall-queued'].includes(message.status),
      ),
    );
    const posts = state.feed.filter(
      (item) => item.authorId === 'user' && ['queued', 'draft'].includes(item.status),
    );
    const comments = state.feed.flatMap((item) =>
      (item.comments || []).filter(
        (comment) => comment.authorId === 'user' && ['queued', 'draft'].includes(comment.status),
      ),
    );
    return messages.length + posts.length + comments.length + state.pendingLikes.length;
  }

  function notificationCount() {
    return batchCount() + (getChatState().friendRequests || []).length;
  }

  function communicationMarkup() {
    const activeBody =
      ui.commTab === 'contacts' ? contactsMarkup() : ui.commTab === 'dynamic' ? feedMarkup() : messageListMarkup();
    const count = batchCount();
    return `
      <section class="tp-screen tp-comm-screen">
        ${communicationHeaderMarkup()}
        ${
          ui.commTab === 'dynamic'
            ? ''
            : `<label class="tp-search">${iconMarkup('search')}<input type="search" data-tp-search value="${escapeAttribute(
                ui.search,
              )}" placeholder="搜索" /></label>`
        }
        <main class="tp-comm-content">${activeBody}</main>
        <section class="tp-send-choice ${count ? 'has-items' : ''}">
          <span>${count ? `有 ${count} 项等待处理` : '回复后可以选择去向'}</span>
          <div>
            <button type="button" data-tp-action="batch-send" ${
              count === 0 || coordinatorBusy ? 'disabled' : ''
            }><strong>${coordinatorBusy ? '处理中…' : '立即让手机 AI 回应'}</strong><small>继续线上聊天</small></button>
            <button type="button" data-tp-action="defer-batch" ${
              count === 0 || coordinatorBusy ? 'disabled' : ''
            }><strong>只保存到正文</strong><small>下一轮再由手机 AI 跟进</small></button>
          </div>
        </section>
        <nav class="tp-comm-nav" aria-label="通讯导航">
          ${commNavButton('messages', 'message', '消息')}
          ${commNavButton('contacts', 'contacts', '联系人')}
          ${commNavButton('dynamic', 'dynamic', '动态')}
        </nav>
      </section>
    `;
  }

  function commNavButton(tab, icon, label) {
    return `<button class="${ui.commTab === tab ? 'is-active' : ''}" type="button" data-tp-action="comm-tab" data-tp-tab="${tab}">
      ${iconMarkup(icon)}<span>${label}</span>
    </button>`;
  }

  function messageBodyMarkup(message, actorName) {
    if (message.status === 'recalled' || message.status === 'recall-queued') {
      return `<p class="tp-recall-copy">${escapeHtml(
        message.author === 'user' ? '你撤回了一条消息' : `${actorName}撤回了一条消息`,
      )}</p>`;
    }
    const sticker = stickerById(message.stickerId);
    return `${
      sticker
        ? `<figure class="tp-message-sticker"><img src="${escapeAttribute(sticker.url)}" alt="${escapeAttribute(
            sticker.note || '表情包',
          )}" /><figcaption>${escapeHtml(sticker.note || '表情包')}</figcaption></figure>`
        : ''
    }${message.text ? `<p>${escapeHtml(applyRegexRules(message.text))}</p>` : ''}`;
  }

  function chatMessageMarkup(message, threadId, partner, isGroup = false) {
    const isUser = message.author === 'user';
    const actor = isUser
      ? getGlobalSettings().profile
      : isGroup
        ? contactById(message.authorId) || partner
        : partner;
    const actorName = isUser ? profileDisplayName() : actor?.name || partner?.name || '角色';
    const status = ['queued', 'draft'].includes(message.status)
      ? ' · 待处理'
      : message.status === 'deferred'
        ? ' · 已保存到正文'
        : '';
    return `
      <div class="tp-bubble-row ${isUser ? 'is-user' : 'is-contact'} ${
        ['queued', 'draft'].includes(message.status) ? 'is-draft' : ''
      } ${message.status === 'recalled' || message.status === 'recall-queued' ? 'is-recalled' : ''}">
        ${
          !isUser
            ? `<div class="tp-message-avatar">${contactAvatarMarkup(actor, 'small')}<small>${escapeHtml(
                actorName,
              )}</small></div>`
            : ''
        }
        <div class="tp-bubble">
          <button type="button" data-tp-action="toggle-message-menu" data-tp-message-id="${escapeAttribute(
            message.id,
          )}" data-tp-thread-id="${escapeAttribute(threadId)}">
            ${messageBodyMarkup(message, actorName)}
            <small>${escapeHtml(message.time)}${status}</small>
          </button>
          ${
            ui.messageMenuId === message.id &&
            isUser &&
            !['recalled', 'recall-queued'].includes(message.status)
              ? `<div class="tp-message-menu"><button type="button" data-tp-action="recall-message" data-tp-message-id="${escapeAttribute(
                  message.id,
                )}" data-tp-thread-id="${escapeAttribute(threadId)}">撤回</button></div>`
              : ''
          }
        </div>
        ${
          isUser
            ? `<div class="tp-message-avatar tp-message-avatar--user">${profileAvatarMarkup(
                getGlobalSettings().profile,
                'small',
              )}<small>我</small></div>`
            : ''
        }
      </div>
    `;
  }

  function threadMarkup(contactId) {
    const state = getChatState();
    const contact = contactById(contactId);
    if (!contact) {
      ui.activeContactId = null;
      return communicationMarkup();
    }
    const messages = state.threads[contact.id]?.messages || [];
    return `
      <section class="tp-screen tp-thread-screen">
        <header class="tp-thread-header">
          <button class="tp-round-button" type="button" data-tp-action="back-to-communication" aria-label="返回通讯">${iconMarkup(
            'back',
          )}</button>
          <button class="tp-thread-person" type="button" data-tp-action="open-contact-home" data-tp-contact-id="${escapeAttribute(
            contact.id,
          )}">${contactAvatarMarkup(contact, 'small')}<span><strong>${escapeHtml(
            contactDisplayName(contact),
          )}</strong><small>${escapeHtml(contact.publicId || '查看主页')}</small></span></button>
          <i></i>
        </header>
        <main class="tp-thread-messages" data-tp-thread-messages>
          ${messages.map((message) => chatMessageMarkup(message, contact.id, contact)).join('')}
        </main>
        <div class="tp-thread-compose">
          <textarea data-tp-thread-draft="${escapeAttribute(contact.id)}" placeholder="回复 ${escapeAttribute(
             contact.name,
           )}…">${escapeHtml(state.drafts[contact.id] || '')}</textarea>
          <button class="tp-compose-send" type="button" data-tp-action="queue-message" data-tp-contact-id="${escapeAttribute(
            contact.id,
          )}" aria-label="发送消息">${iconMarkup('send')}</button>
        </div>
      </section>
    `;
  }

  function contactArtStatusMarkup(contact, artKind) {
    const status = contact?.artStatus?.[artKind] || '';
    if (!status) return '';
    const loading = ['prompting', 'generating'].includes(status);
    const text = status === 'prompting'
      ? '正在准备生图提示词…'
      : status === 'generating'
        ? '图片生成中…'
        : '生成失败，请检查生图设置';
    return `<span class="tp-profile-art-status tp-profile-art-status--${escapeAttribute(artKind)} ${
      loading ? 'is-loading' : 'is-error'
    }">${loading ? '<span class="tp-loading-spinner" aria-hidden="true"></span>' : '<b>!</b>'}<span>${escapeHtml(
      text,
    )}</span></span>`;
  }

  function contactProfileMarkup(contactId) {
    const contact = contactById(contactId);
    if (!contact) return communicationMarkup();
    const background = contact.background
      ? `style="background-image:url('${escapeAttribute(contact.background)}')"`
      : '';
    return `
      <section class="tp-screen tp-contact-profile-screen">
        <header class="tp-profile-wall tp-profile-wall--${escapeAttribute(
          contact.backgroundStyle || 'aurora',
        )} ${contact.background ? 'has-image' : ''}" ${background}>
          <button class="tp-round-button" type="button" data-tp-action="back-to-communication" aria-label="返回通讯">${iconMarkup(
            'back',
          )}</button>
          <button class="tp-small-button" type="button" data-tp-action="edit-contact" data-tp-contact-id="${escapeAttribute(
            contact.id,
          )}">编辑</button>
          ${contactArtStatusMarkup(contact, 'background')}
        </header>
        <main class="tp-contact-profile">
          <div class="tp-profile-identity">
            <span class="tp-profile-avatar-slot">
              ${contactAvatarMarkup(contact, 'hero')}
              ${contactArtStatusMarkup(contact, 'avatar')}
            </span>
            <div>
              <h2>${escapeHtml(contact.name)}</h2>
              <span>${escapeHtml(contact.publicId || '未设置公开 ID')}</span>
              ${contact.remark ? `<small>备注：${escapeHtml(contact.remark)}</small>` : ''}
            </div>
          </div>
          <p class="tp-profile-signature">${escapeHtml(
            contact.signature || '这个人还没有留下个性签名。',
          )}</p>
          <div class="tp-contact-actions">
            <button type="button" data-tp-action="open-thread" data-tp-contact-id="${escapeAttribute(
              contact.id,
            )}">${iconMarkup('message')}<span>发送消息</span></button>
            <button type="button" data-tp-action="open-contact-dynamic" data-tp-contact-id="${escapeAttribute(
              contact.id,
            )}">${iconMarkup('dynamic')}<span>动态</span></button>
          </div>
          <p class="tp-profile-edit-hint">头像、背景墙与专属图库都收在左上角“编辑”中。</p>
        </main>
      </section>
    `;
  }

  function groupThreadMarkup(groupId) {
    const state = getChatState();
    const group = groupById(groupId);
    if (!group) return communicationMarkup();
    const messages = state.threads[group.id]?.messages || [];
    return `
      <section class="tp-screen tp-thread-screen">
        <header class="tp-thread-header">
          <button class="tp-round-button" type="button" data-tp-action="back-to-communication" aria-label="返回通讯">${iconMarkup(
            'back',
          )}</button>
          ${groupAvatarMarkup(group, 'small')}
          <span><strong>${escapeHtml(group.name)}</strong><small>${
            group.type === 'observer'
              ? `旁观 · ${escapeHtml(groupMemberSummary(group))}`
              : escapeHtml(groupMemberSummary(group))
          }</small></span><i></i>
        </header>
        <main class="tp-thread-messages">
          ${messages.map((message) => chatMessageMarkup(message, group.id, group, true)).join('')}
        </main>
        ${
          group.type === 'observer'
            ? '<div class="tp-observer-note">旁观模式只能查看；你无法发言，角色也不知道你能看到这里。</div>'
            : `<div class="tp-thread-compose"><textarea data-tp-thread-draft="${escapeAttribute(
                group.id,
              )}" placeholder="发送到 ${escapeAttribute(group.name)}…">${escapeHtml(
                state.drafts[group.id] || '',
              )}</textarea><button class="tp-compose-send" type="button" data-tp-action="queue-group-message" data-tp-group-id="${escapeAttribute(
                group.id,
              )}" aria-label="发送群聊消息">${iconMarkup('send')}</button></div>`
        }
      </section>
    `;
  }

  function ordinalSummaryName(index) {
    const names = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    return `第${names[index] || index + 1}次总结摘要`;
  }

  function summaryMarkup() {
    const settings = getGlobalSettings();
    const state = getChatState();
    return `
      <section class="tp-screen tp-page-screen">
        ${genericHeader('小总结', `发送最近 ${settings.contextTurns} 条正文时一并提供`)}
        <main class="tp-page-scroll">
          <div class="tp-summary-list">
            ${state.summaries
              .map(
                (summary, index) => `
                  <details class="tp-summary-item">
                    <summary><span><strong>${escapeHtml(
                      summary.title || ordinalSummaryName(index),
                    )}</strong><small>${summary.text ? `${summary.text.length} 字` : '尚未填写'}</small></span><b>⌄</b></summary>
                    <div>
                      <label class="tp-field tp-field--compact"><span>摘要名称</span><input data-tp-summary-title="${escapeAttribute(
                        summary.id,
                      )}" value="${escapeAttribute(summary.title || ordinalSummaryName(index))}" /></label>
                      <label class="tp-field"><span>摘要正文</span><textarea class="tp-summary-editor" data-tp-summary-text="${escapeAttribute(
                        summary.id,
                      )}" maxlength="16000" placeholder="记录剧情、关系变化与重要约定…">${escapeHtml(
                        summary.text,
                      )}</textarea></label>
                      <div class="tp-summary-meta"><span>${
                        summary.updatedAt ? `更新于 ${escapeHtml(formatDate(summary.updatedAt))}` : '尚未保存'
                      }</span><button class="tp-text-button" type="button" data-tp-action="delete-summary" data-tp-summary-id="${escapeAttribute(
                        summary.id,
                      )}">删除</button></div>
                    </div>
                  </details>
                `,
              )
              .join('')}
          </div>
          <div class="tp-summary-actions">
            <button class="tp-secondary-button" type="button" data-tp-action="add-summary">＋ 新增摘要</button>
            <button class="tp-primary-button" type="button" data-tp-action="save-summaries">保存修改</button>
          </div>

          <div class="tp-summary-generator">
            <strong>自动生成小总结</strong>
            <p>指定 SillyTavern 聊天楼层范围，生成后回填到选中的摘要。</p>
            <div class="tp-summary-sentence">
              <span>从</span>
              <input aria-label="起始楼层" type="number" min="0" data-tp-summary-range="start" value="0" />
              <span>楼 到</span>
              <input aria-label="结束楼层" type="number" min="0" data-tp-summary-range="end" value="${Math.max(
                0,
                (getContext()?.chat?.length || 1) - 1,
              )}" />
              <span>楼</span>
            </div>
            <label class="tp-summary-target"><span>回填到：</span><select data-tp-summary-target>${state.summaries
                .map(
                  (summary, index) =>
                    `<option value="${escapeAttribute(summary.id)}">${escapeHtml(
                      summary.title || ordinalSummaryName(index),
                    )}</option>`,
                )
                .join('')}</select></label>
            <button class="tp-primary-button tp-full-button" type="button" data-tp-action="generate-summary-range" ${
              coordinatorBusy ? 'disabled' : ''
            }>${coordinatorBusy ? '手机 AI 正在整理…' : '确认并生成'}</button>
          </div>
        </main>
      </section>
    `;
  }

  function galleryItemMarkup(item) {
    const owner = contactById(item.authorId);
    const loading = ['prompting', 'generating'].includes(item.status);
    const statusText =
      item.status === 'prompting'
        ? '正在让手机 AI 编写生图提示词…'
        : item.status === 'generating'
          ? `正在生成：${item.prompt || '图片'}`
          : item.status === 'error'
            ? `生成失败：${item.error || '请检查生图接口设置'}`
            : item.prompt || '等待启用生图功能';
    return `
      <article class="tp-gallery-item ${item.status !== 'ready' ? 'is-placeholder' : ''}">
        ${
          item.url
            ? `<img src="${escapeAttribute(item.url)}" alt="${escapeAttribute(item.prompt || '相册照片')}" />`
            : `<div class="tp-gallery-placeholder tp-gallery-placeholder--${escapeAttribute(item.status || 'waiting')}">
                ${loading ? '<span class="tp-loading-spinner" aria-hidden="true"></span>' : `<span>${iconMarkup('image')}</span>`}
                <small>${escapeHtml(statusText)}</small>
              </div>`
        }
        <footer><strong>${escapeHtml(owner ? `${owner.name}的专属图库` : '通用图库')}</strong><small>${escapeHtml(
          item.time || '',
        )}</small><button type="button" data-tp-action="delete-gallery-item" data-tp-gallery-id="${escapeAttribute(
          item.id,
        )}" aria-label="删除这张图片">×</button></footer>
      </article>
    `;
  }

  function galleryCollectionMarkup(items, emptyText) {
    return items.length
      ? `<div class="tp-gallery-grid">${items.map(galleryItemMarkup).join('')}</div>`
      : `<div class="tp-empty tp-empty--gallery"><span>▧</span><strong>这里还没有图片</strong><p>${escapeHtml(
          emptyText,
        )}</p></div>`;
  }

  function stickerGalleryMarkup(state) {
    return `
      <button class="tp-secondary-button tp-full-button tp-upload-button" type="button" data-tp-action="add-sticker">${iconMarkup(
        'sticker',
      )} 上传表情包并添加注释</button>
      ${
        state.stickers.length
          ? `<div class="tp-sticker-grid">${state.stickers
              .map(
                (sticker) => `
                  <article class="tp-sticker-card">
                    <img src="${escapeAttribute(sticker.url)}" alt="${escapeAttribute(
                      sticker.note || '表情包',
                    )}" />
                    <p>${escapeHtml(sticker.note || '未添加注释')}</p>
                    <small>${
                      sticker.ownerId ? `${escapeHtml(contactName(sticker.ownerId))}专属` : '所有角色可用'
                    }</small>
                    <button type="button" data-tp-action="delete-sticker" data-tp-sticker-id="${escapeAttribute(
                      sticker.id,
                    )}" aria-label="删除表情包">×</button>
                  </article>
                `,
              )
              .join('')}</div>`
          : `<div class="tp-empty tp-empty--gallery"><span>☺</span><strong>还没有表情包</strong><p>上传后写清楚适用语气，手机 AI 就能按注释选择。</p></div>`
      }
    `;
  }

  function personalGalleryMarkup(state) {
    return `
      <div class="tp-personal-galleries">
        ${state.contacts
          .map((contact) => {
            const items = state.gallery.filter((item) => item.authorId === contact.id);
            return `
              <details class="tp-personal-gallery">
                <summary>
                  ${contactAvatarMarkup(contact, 'small')}
                  <span><strong>${escapeHtml(contact.name)}的专属图库</strong><small>${items.length} 张图片</small></span>
                  <b>⌄</b>
                </summary>
                <div>
                  <label class="tp-secondary-button tp-upload-button">${iconMarkup('upload')} 上传到专属图库
                    <input hidden multiple type="file" accept="image/*" data-tp-gallery-upload data-tp-contact-id="${escapeAttribute(
                      contact.id,
                    )}" />
                  </label>
                  ${galleryCollectionMarkup(items, '可从角色主页的“编辑”中上传，也可以让 AI 生成。')}
                </div>
              </details>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function galleryMarkup() {
    const state = getChatState();
    const aiItems = state.gallery.filter((item) => item.source !== 'upload');
    const uploadedItems = state.gallery.filter((item) => item.source === 'upload');
    const body =
      ui.galleryTab === 'upload'
        ? `
          <label class="tp-secondary-button tp-full-button tp-upload-button">${iconMarkup(
            'upload',
          )} 从本地上传照片<input hidden multiple type="file" accept="image/*" data-tp-gallery-upload /></label>
          ${galleryCollectionMarkup(uploadedItems, '玩家从本地上传的图片会保存在这里。')}
        `
        : ui.galleryTab === 'stickers'
          ? stickerGalleryMarkup(state)
          : ui.galleryTab === 'people'
            ? personalGalleryMarkup(state)
            : galleryCollectionMarkup(aiItems, '手机 AI 返回 imageJobs 或兼容的完整 IMAGE 标记后，生图任务会出现在这里。');
    return `
      <section class="tp-screen tp-page-screen">
        ${genericHeader('图库', '图片、专属图库和表情包分开保存')}
        <main class="tp-page-scroll">
          <nav class="tp-gallery-tabs" aria-label="图库分类">
            ${[
              ['ai', 'AI 图册'],
              ['upload', '上传图册'],
              ['stickers', '表情包'],
              ['people', '专属图库'],
            ]
              .map(
                ([id, label]) =>
                  `<button class="${ui.galleryTab === id ? 'is-active' : ''}" type="button" data-tp-action="gallery-tab" data-tp-gallery-tab="${id}">${label}</button>`,
              )
              .join('')}
          </nav>
          ${body}
        </main>
      </section>
    `;
  }

  function supportedProfilesMarkup(selectedId) {
    const context = getContext();
    let profiles = [];
    try {
      profiles = context?.ConnectionManagerRequestService?.getSupportedProfiles?.() || [];
    } catch {
      profiles = [];
    }

    return `
      <option value="">请选择酒馆连接预设</option>
      ${profiles
        .map(
          (profile) =>
            `<option value="${escapeAttribute(profile.id)}" ${
              profile.id === selectedId ? 'selected' : ''
            }>${escapeHtml(profile.name)}</option>`,
        )
        .join('')}
    `;
  }

  function aboutMarkup() {
    const settings = getGlobalSettings();
    return `
      <section class="tp-screen tp-page-screen">
        ${genericHeader('关于', `酒馆小手机 ${VERSION}`)}
        <main class="tp-page-scroll tp-settings">
          ${settingsSection(
            'api',
            '接口',
            '手机主 AI 与生图 AI 独立连接',
            apiSettingsMarkup(settings),
          )}
          ${settingsSection('appearance', '外观', '主题和强调色', appearanceSettingsMarkup(settings))}
          ${settingsSection('regex', '正则', '内置规则可以关闭、修改或删除', regexSettingsMarkup(settings))}
          ${settingsSection('presets', '预设', '角色行动判断与手机规则', presetSettingsMarkup(settings))}
          ${settingsSection(
            'image-book',
            '生图世界书',
            '生图规则、标记与 Prompt 示例',
            imageBookMarkup(settings),
          )}
          ${settingsSection('context', '上下文', '正文条数与小总结发送方式', contextSettingsMarkup(settings))}

          <div class="tp-version-card">
            <span>TP</span>
            <p><strong>酒馆小手机</strong><small>版本 ${VERSION} · 独立 API 联动原型</small></p>
          </div>
        </main>
      </section>
    `;
  }

  function settingsSection(id, title, subtitle, content, open = false) {
    return `
      <details class="tp-settings-section" ${open || ui.settingsOpen === id ? 'open' : ''}>
        <summary data-tp-action="toggle-settings-section" data-tp-section-id="${escapeAttribute(
          id,
        )}"><span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(
          subtitle,
        )}</small></span><b>⌄</b></summary>
        <div class="tp-settings-section__body" data-tp-settings-section="${escapeAttribute(id)}">${content}</div>
      </details>
    `;
  }

  function apiSettingsMarkup(settings) {
    const phone = settings.phoneApi;
    const image = settings.imageApi;
    const imageGeneration = settings.imageGeneration;
    const phoneBusy = ['loading', 'testing', 'connecting'].includes(apiRuntime.phone.phase);
    const imageBusy = ['loading', 'testing', 'connecting'].includes(apiRuntime.image.phase);
    return `
      <div class="tp-setting-group">
        <div class="tp-setting-title"><span><strong>手机主 AI</strong><small>统筹全部角色消息、动态和生图判断</small></span>
          <label class="tp-switch"><input type="checkbox" data-tp-global-path="phoneApi.enabled" ${
            phone.enabled ? 'checked' : ''
          } /><span></span></label>
        </div>
        <label class="tp-field tp-field--compact">
          <span>连接方式</span>
          <select data-tp-global-path="phoneApi.transport">
            <option value="profile" ${phone.transport === 'profile' ? 'selected' : ''}>酒馆连接预设（推荐）</option>
            <option value="custom" ${phone.transport === 'custom' ? 'selected' : ''}>自定义 OpenAI 兼容接口</option>
          </select>
        </label>
        ${
          phone.transport === 'profile'
            ? `<label class="tp-field tp-field--compact"><span>连接预设</span><select data-tp-global-path="phoneApi.profileId">${supportedProfilesMarkup(
                phone.profileId,
              )}</select></label>`
            : `
              ${textField('API 地址', 'phoneApi.url', phone.url, 'https://example.com/v1')}
              ${secretField('手机 API 密钥', 'phone', '仅保存在当前浏览器页面，关闭后需要重新填写')}
              <label class="tp-field tp-field--compact"><span>模型名称</span>
                <input list="tp-phone-model-list" data-tp-global-path="phoneApi.model" value="${escapeAttribute(
                  phone.model,
                )}" placeholder="先点击“获取模型”或直接填写" />
                <datalist id="tp-phone-model-list">${(phone.models || [])
                  .map((model) => `<option value="${escapeAttribute(model)}"></option>`)
                  .join('')}</datalist>
              </label>
            `
        }
        <div class="tp-two-fields">
          ${numberField('最大输出 Token', 'phoneApi.maxTokens', phone.maxTokens, 256, 30000)}
          ${numberField('温度', 'phoneApi.temperature', phone.temperature, 0, 2, 0.1)}
        </div>
        ${numberField('请求超时（秒）', 'phoneApi.timeoutSeconds', phone.timeoutSeconds, 10, 180)}
        <label class="tp-check-row"><input type="checkbox" data-tp-global-path="phoneApi.autoObserve" ${
          phone.autoObserve ? 'checked' : ''
        } /><span><strong>正文结束后自动观察</strong><small>不会阻塞正文显示；失败时也不影响主聊天。</small></span></label>
        <div class="tp-connection-actions">
          ${
            phone.transport === 'custom'
              ? `<button class="tp-secondary-button" type="button" data-tp-action="fetch-phone-models" ${
                  phoneBusy ? 'disabled' : ''
                }>${apiRuntime.phone.phase === 'loading' ? '获取中…' : '获取模型'}</button>`
              : ''
          }
          <button class="tp-primary-button" type="button" data-tp-action="connect-phone-api" ${
            phoneBusy ? 'disabled' : ''
          }>${apiRuntime.phone.phase === 'connecting' ? '连接中…' : '连接'}</button>
          <button class="tp-secondary-button" type="button" data-tp-action="test-phone-api" ${
            phoneBusy ? 'disabled' : ''
          }>${apiRuntime.phone.phase === 'testing' ? '测试中…' : '测试'}</button>
          ${apiStatusMarkup('phone', phone.connected)}
        </div>
      </div>

      <div class="tp-setting-divider"></div>

      <div class="tp-setting-group">
        <div class="tp-setting-title"><span><strong>AI 生图总开关</strong><small>同时控制世界书、自动标记和生图模型</small></span>
          <label class="tp-switch"><input type="checkbox" data-tp-global-path="imageGeneration.enabled" ${
            imageGeneration.enabled ? 'checked' : ''
          } /><span></span></label>
        </div>
        <div class="tp-inline-note">${
          imageGeneration.enabled
            ? '已启用：手机主 AI 会接收生图世界书，并可返回 imageJobs 生图任务。'
            : '已关闭：不会发送生图世界书，也不会请求任何生图模型。'
        }</div>
        <label class="tp-field tp-field--compact">
          <span>生图接口</span>
          <select data-tp-global-path="imageApi.transport">
            <option value="builtin" ${image.transport === 'builtin' ? 'selected' : ''}>酒馆内置生图</option>
            <option value="nai" ${image.transport === 'nai' ? 'selected' : ''}>NovelAI（NAI）</option>
            <option value="comfyui" ${image.transport === 'comfyui' ? 'selected' : ''}>本地 ComfyUI</option>
            <option value="banana" ${image.transport === 'banana' ? 'selected' : ''}>Nano Banana / Gemini Image</option>
            <option value="openai" ${image.transport === 'openai' ? 'selected' : ''}>OpenAI 官方 Images</option>
            <option value="custom" ${image.transport === 'custom' ? 'selected' : ''}>自定义 OpenAI 兼容接口（中转站）</option>
          </select>
        </label>
        ${imageProviderFields(image)}
        <div class="tp-connection-actions">
          <button class="tp-secondary-button" type="button" data-tp-action="fetch-image-models" ${
            imageBusy ? 'disabled' : ''
          }>${apiRuntime.image.phase === 'loading' ? '获取中…' : '获取模型'}</button>
          <button class="tp-primary-button" type="button" data-tp-action="connect-image-api" ${
            imageBusy ? 'disabled' : ''
          }>${apiRuntime.image.phase === 'connecting' ? '连接中…' : '连接'}</button>
          ${apiStatusMarkup('image', image.connected)}
        </div>
        <label class="tp-check-row"><input type="checkbox" data-tp-global-path="imageGeneration.autoAfterStory" ${
          imageGeneration.autoAfterStory ? 'checked' : ''
        } /><span><strong>正文结束后自动判断生图</strong><small>没有 imageJobs 或完整兼容标记时不会调用生图。</small></span></label>
        <label class="tp-check-row"><input type="checkbox" data-tp-global-path="imageGeneration.autoContactArt" ${
          imageGeneration.autoContactArt ? 'checked' : ''
        } /><span><strong>新角色自动补全头像和背景</strong><small>第一次识别到新角色后请求主 AI 编写专属提示词。</small></span></label>
        <button class="tp-secondary-button tp-compact-button" type="button" data-tp-action="test-image-tag">测试标记</button>
      </div>
    `;
  }

  function imageProviderFields(image) {
    if (image.transport === 'builtin') {
      return `<div class="tp-inline-note">调用 SillyTavern 已配置的 Image Generation。酒馆内部使用 NAI 或 ComfyUI 时，小手机会沿用该连接。</div>`;
    }
    if (image.transport === 'comfyui') {
      return `
        ${textField('ComfyUI 地址', 'imageApi.url', image.url, 'http://127.0.0.1:8188')}
        ${imageModelField(image, '工作流模型', '从 object_info 读取；工作流需使用 {{model}}')}
        <label class="tp-field"><span><strong>API 工作流 JSON</strong><small>提示词写成 {{prompt}}；需要切换模型时写成 {{model}}。</small></span><textarea class="tp-code-editor" data-tp-global-path="imageApi.comfyWorkflow">${escapeHtml(
          image.comfyWorkflow || '',
        )}</textarea></label>
        ${numberField('请求超时（秒）', 'imageApi.timeoutSeconds', image.timeoutSeconds, 10, 180)}
      `;
    }
    if (image.transport === 'nai') {
      return `
        <div class="tp-inline-note">使用 NovelAI 官方接口。这里只需要填写 NAI 密钥；若使用 One API 或聚合中转，请选择“自定义 OpenAI 兼容接口”。</div>
        ${secretField('NAI 密钥', imageSecretKind('nai'), '仅保存在当前浏览器页面')}
        ${imageModelField(image, 'NAI 模型', '获取支持的模型或手动填写')}
        <div class="tp-two-fields">
          ${textField('图片尺寸', 'imageApi.size', image.size, '832x1216')}
          ${numberField('采样步数', 'imageApi.naiSteps', image.naiSteps, 1, 50)}
        </div>
        ${textField('反向提示词', 'imageApi.negativePrompt', image.negativePrompt, 'lowres, bad anatomy')}
        ${numberField('请求超时（秒）', 'imageApi.timeoutSeconds', image.timeoutSeconds, 10, 180)}
      `;
    }
    if (image.transport === 'banana') {
      return `
        ${textField('Gemini API 地址', 'imageApi.url', image.url, 'https://generativelanguage.googleapis.com/v1beta')}
        ${secretField('Gemini API 密钥', imageSecretKind('banana'), '仅保存在当前浏览器页面')}
        ${imageModelField(image, '图像模型', '从 Gemini 读取或手动填写')}
        ${textField('图片尺寸', 'imageApi.size', image.size, '1024x1024')}
        ${numberField('请求超时（秒）', 'imageApi.timeoutSeconds', image.timeoutSeconds, 10, 180)}
      `;
    }
    return `
      ${textField(
        image.transport === 'custom' ? '中转站 API 地址' : 'OpenAI API 地址',
        'imageApi.url',
        image.url,
        'https://api.openai.com/v1',
      )}
      ${secretField('生图 API 密钥', imageSecretKind(image.transport), '仅保存在当前浏览器页面')}
      ${imageModelField(image, '生成模型', '获取模型或手动填写')}
      ${numberField('请求超时（秒）', 'imageApi.timeoutSeconds', image.timeoutSeconds, 10, 180)}
      ${textField('图片尺寸', 'imageApi.size', image.size, '1024x1024')}
    `;
  }

  function imageModelField(image, label, placeholder) {
    return `<label class="tp-field tp-field--compact"><span>${escapeHtml(label)}</span>
      <input list="tp-image-model-list" data-tp-global-path="imageApi.model" value="${escapeAttribute(
        image.model,
      )}" placeholder="${escapeAttribute(placeholder)}" />
      <datalist id="tp-image-model-list">${(image.models || [])
        .map((model) => `<option value="${escapeAttribute(model)}"></option>`)
        .join('')}</datalist>
    </label>`;
  }

  function appearanceSettingsMarkup(settings) {
    return `
      <label class="tp-field tp-field--compact"><span>手机主题</span>
        <select data-tp-global-path="theme">
          <option value="midnight" ${settings.theme === 'midnight' ? 'selected' : ''}>极夜黑</option>
          <option value="mist" ${settings.theme === 'mist' ? 'selected' : ''}>雾蓝灰</option>
          <option value="paper" ${settings.theme === 'paper' ? 'selected' : ''}>柔纸白</option>
          <option value="lavender" ${settings.theme === 'lavender' ? 'selected' : ''}>淡紫雾</option>
          <option value="forest" ${settings.theme === 'forest' ? 'selected' : ''}>松林绿</option>
          <option value="sunset" ${settings.theme === 'sunset' ? 'selected' : ''}>暖暮橙</option>
        </select>
      </label>
      <label class="tp-field tp-field--compact"><span>强调色</span>
        <select data-tp-global-path="accent">
          <option value="blue" ${settings.accent === 'blue' ? 'selected' : ''}>QQ 蓝</option>
          <option value="violet" ${settings.accent === 'violet' ? 'selected' : ''}>暮光紫</option>
          <option value="rose" ${settings.accent === 'rose' ? 'selected' : ''}>晚霞粉</option>
          <option value="cyan" ${settings.accent === 'cyan' ? 'selected' : ''}>清透青</option>
          <option value="green" ${settings.accent === 'green' ? 'selected' : ''}>薄荷绿</option>
          <option value="orange" ${settings.accent === 'orange' ? 'selected' : ''}>日落橙</option>
        </select>
      </label>
      <label class="tp-field tp-field--compact"><span>美化样式</span>
        <select data-tp-global-path="visualStyle">
          <option value="classic" ${settings.visualStyle === 'classic' ? 'selected' : ''}>简约原生</option>
          <option value="glass" ${settings.visualStyle === 'glass' ? 'selected' : ''}>磨砂玻璃</option>
          <option value="soft" ${settings.visualStyle === 'soft' ? 'selected' : ''}>柔和卡片</option>
        </select>
      </label>
      <label class="tp-check-row"><input type="checkbox" data-tp-global-path="launcherVisible" ${
        settings.launcherVisible ? 'checked' : ''
      } /><span><strong>显示桌面悬浮图标</strong><small>关闭后仍可从 SillyTavern 输入框左侧的固定入口打开。</small></span></label>
      <button class="tp-secondary-button tp-compact-button" type="button" data-tp-action="reset-phone-position">重置电脑端窗口位置</button>
      <div class="tp-wallpaper-setting">
        <div class="tp-wallpaper-preview ${settings.wallpaper ? 'has-image' : ''}" ${
          settings.wallpaper
            ? `style="background-image:url('${escapeAttribute(settings.wallpaper)}')"`
            : ''
        }><span>${settings.wallpaper ? '当前壁纸' : '未导入自定义壁纸'}</span></div>
        <div>
          <label class="tp-secondary-button">${iconMarkup('wallpaper')} 选择壁纸
            <input hidden type="file" accept="image/*" data-tp-wallpaper-upload />
          </label>
          ${
            settings.wallpaper
              ? '<button class="tp-text-button" type="button" data-tp-action="clear-wallpaper">移除壁纸</button>'
              : ''
          }
        </div>
      </div>
      <div class="tp-theme-dots"><span></span><span></span><span></span><span></span></div>
    `;
  }

  function regexSettingsMarkup(settings) {
    return `
      <div class="tp-config-list">
        ${settings.regexRules
          .map(
            (rule) => `
              <article class="tp-config-row">
                <label class="tp-switch"><input type="checkbox" data-tp-action="toggle-regex" data-tp-regex-id="${escapeAttribute(
                  rule.id,
                )}" ${rule.enabled ? 'checked' : ''} /><span></span></label>
                <button type="button" data-tp-action="edit-regex" data-tp-regex-id="${escapeAttribute(
                  rule.id,
                )}"><strong>${escapeHtml(rule.name)}</strong><small>${escapeHtml(
                  rule.kind === 'fold' ? '折叠模块' : rule.pattern,
                )}</small></button>
                <button class="tp-icon-danger" type="button" data-tp-action="delete-regex" data-tp-regex-id="${escapeAttribute(
                  rule.id,
                )}" aria-label="删除正则">×</button>
              </article>
            `,
          )
          .join('')}
      </div>
      <button class="tp-secondary-button tp-full-button" type="button" data-tp-action="add-regex">＋ 新增正则</button>
    `;
  }

  function presetSettingsMarkup(settings) {
    const activeSet = activePresetSet(settings);
    const rules = activeSet?.rules || [];
    return `
      <div class="tp-settings-tools" aria-label="预设文件操作">
        <label title="载入预设" aria-label="载入预设">${iconMarkup('import')}<input hidden type="file" accept="application/json,.json" data-tp-import-presets /></label>
        <button type="button" title="导出预设" aria-label="导出预设" data-tp-action="export-presets">${iconMarkup(
          'export',
        )}</button>
        <select class="tp-preset-selector" data-tp-action="select-preset-set" aria-label="选择正在使用的预设">
          ${(settings.presetLibrary || [])
            .map(
              (item) =>
                `<option value="${escapeAttribute(item.id)}" ${
                  item.id === activeSet?.id ? 'selected' : ''
                }>${escapeHtml(item.name)}</option>`,
            )
            .join('')}
        </select>
        <button type="button" title="新建预设" aria-label="新建预设" data-tp-action="add-preset-set">＋</button>
        <button type="button" title="删除当前预设" aria-label="删除当前预设" data-tp-action="delete-preset-set">×</button>
      </div>
      <div class="tp-inline-note">当前启用“${escapeHtml(
        activeSet?.name || '默认预设',
      )}”。这里的规则会真实发送给手机主 AI。</div>
      <div class="tp-config-list">
        ${rules
          .map(
            (preset) => `
              <article class="tp-config-row">
                <label class="tp-switch"><input type="checkbox" data-tp-action="toggle-preset" data-tp-preset-id="${escapeAttribute(
                  preset.id,
                )}" ${preset.enabled ? 'checked' : ''} /><span></span></label>
                <button type="button" data-tp-action="edit-preset" data-tp-preset-id="${escapeAttribute(
                  preset.id,
                )}"><strong>${escapeHtml(preset.name)}</strong><small>${escapeHtml(
                  preset.content.slice(0, 46),
                )}${preset.content.length > 46 ? '…' : ''}</small></button>
                <button class="tp-icon-danger" type="button" data-tp-action="delete-preset" data-tp-preset-id="${escapeAttribute(
                  preset.id,
                )}" aria-label="删除预设">×</button>
              </article>
            `,
          )
          .join('')}
      </div>
      <button class="tp-secondary-button tp-full-button" type="button" data-tp-action="add-preset">＋ 新增规则</button>
    `;
  }

  function imageBookMarkup(settings) {
    const entries = settings.imageWorldBook?.entries || [];
    return `
      <div class="tp-setting-title">
        <span><strong>默认生图世界书</strong><small>${
          settings.imageGeneration.enabled
            ? '总开关已启用，启用的条目会发送给手机主 AI。'
            : '总开关已关闭，这份世界书不会占用 Token。'
        }</small></span>
      </div>
      <div class="tp-settings-tools" aria-label="生图世界书文件操作">
        <label title="载入生图世界书" aria-label="载入生图世界书">${iconMarkup('import')}<input hidden type="file" accept="application/json,.json" data-tp-import-image-book /></label>
        <button type="button" title="导出生图世界书" aria-label="导出生图世界书" data-tp-action="export-image-book">${iconMarkup(
          'export',
        )}</button>
        <span>每条规则都可以单独开启、修改或删除。</span>
      </div>
      <div class="tp-config-list">
        ${entries
          .map(
            (entry) => `
              <article class="tp-config-row">
                <label class="tp-switch"><input type="checkbox" data-tp-action="toggle-image-rule" data-tp-image-rule-id="${escapeAttribute(
                  entry.id,
                )}" ${entry.enabled !== false ? 'checked' : ''} /><span></span></label>
                <button type="button" data-tp-action="edit-image-rule" data-tp-image-rule-id="${escapeAttribute(
                  entry.id,
                )}"><strong>${escapeHtml(entry.name)}</strong><small>${escapeHtml(
                  entry.content.slice(0, 46),
                )}${entry.content.length > 46 ? '…' : ''}</small></button>
                <button class="tp-icon-danger" type="button" data-tp-action="delete-image-rule" data-tp-image-rule-id="${escapeAttribute(
                  entry.id,
                )}" aria-label="删除生图规则">×</button>
              </article>
            `,
          )
          .join('')}
      </div>
      <button class="tp-secondary-button tp-full-button" type="button" data-tp-action="add-image-rule">＋ 新增生图规则</button>
      <div class="tp-inline-note">推荐由主 AI 返回 JSON 的 <strong>imageJobs</strong>；同时兼容完整的 <strong>[IMAGE]...[/IMAGE]</strong> 标记。</div>
    `;
  }

  function contextSettingsMarkup(settings) {
    return `
      <label class="tp-field tp-field--compact"><span><strong>发送最近几条正文</strong><small>小总结会另外附带，不计入这里。</small></span>
        <input type="number" min="1" max="50" step="1" data-tp-global-path="contextTurns" value="${escapeAttribute(
          settings.contextTurns,
        )}" />
      </label>
      <div class="tp-inline-note">
        当前共有 <strong>${getChatState().summaries.length}</strong> 份小总结；只有填写正文的摘要才会发送。
      </div>
      <label class="tp-check-row"><input type="checkbox" checked disabled /><span><strong>正文联动折叠</strong><small>手机内容绑定到用户下一条正文，并在消息下方显示折叠卡片。</small></span></label>
    `;
  }

  function textField(label, path, value, placeholder = '') {
    return `<label class="tp-field tp-field--compact"><span>${escapeHtml(
      label,
    )}</span><input data-tp-global-path="${escapeAttribute(path)}" value="${escapeAttribute(
      value,
    )}" placeholder="${escapeAttribute(placeholder)}" /></label>`;
  }

  function numberField(label, path, value, min, max, step = 1) {
    return `<label class="tp-field tp-field--compact"><span>${escapeHtml(
      label,
    )}</span><input type="number" data-tp-global-path="${escapeAttribute(path)}" value="${escapeAttribute(
      value,
    )}" min="${min}" max="${max}" step="${step}" /></label>`;
  }

  function secretField(label, kind, help) {
    const hasSecret = Boolean(getSessionSecret(kind));
    return `<label class="tp-field tp-field--compact"><span>${escapeHtml(
      label,
    )}<small>${escapeHtml(help)}${hasSecret ? ' · 当前会话已有密钥，输入新值即可替换' : ''}</small></span><input type="password" data-tp-api-secret="${escapeAttribute(
      kind,
    )}" value="" placeholder="${hasSecret ? '已保存；输入新密钥可替换' : 'sk-…'}" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" /></label>`;
  }

  function render(root = document.getElementById(ROOT_ID)) {
    if (!root) return;
    const settings = getGlobalSettings();
    root.dataset.tpTheme = settings.theme;
    root.dataset.tpAccent = settings.accent;
    root.dataset.tpVisualStyle = settings.visualStyle || 'classic';
    root.classList.toggle('tp-root--launcher-hidden', !settings.launcherVisible);
    root.style.setProperty(
      '--tp-wallpaper-image',
      settings.wallpaper ? `url("${String(settings.wallpaper).replaceAll('"', '%22')}")` : 'none',
    );
    const stage = root.querySelector('[data-tp-stage]');
    if (!stage) return;
    const previousSettingsScroll =
      ui.view === 'about' ? stage.querySelector('.tp-page-scroll')?.scrollTop ?? null : null;

    if (ui.view === 'communication') {
      if (ui.contactProfileId) stage.innerHTML = contactProfileMarkup(ui.contactProfileId);
      else if (ui.activeContactId) stage.innerHTML = threadMarkup(ui.activeContactId);
      else if (ui.activeGroupId) stage.innerHTML = groupThreadMarkup(ui.activeGroupId);
      else stage.innerHTML = communicationMarkup();
    } else if (ui.view === 'summary') {
      stage.innerHTML = summaryMarkup();
    } else if (ui.view === 'gallery') {
      stage.innerHTML = galleryMarkup();
    } else if (ui.view === 'about') {
      stage.innerHTML = aboutMarkup();
    } else {
      stage.innerHTML = homeMarkup();
    }

    requestAnimationFrame(() => {
      applySavedWindowPosition(root);
      applySavedLauncherPosition(root);
      refreshApiStatus(root);
      if (previousSettingsScroll !== null) {
        const settingsScroll = root.querySelector('[data-tp-stage] .tp-page-scroll');
        if (settingsScroll) settingsScroll.scrollTop = previousSettingsScroll;
      }
      const messages = root.querySelector('[data-tp-thread-messages]');
      if (messages) messages.scrollTop = messages.scrollHeight;
    });
  }

  function updateClock(root) {
    const clock = root.querySelector('[data-tp-clock]');
    if (clock) clock.textContent = nowTime();
  }

  function isMobileViewport() {
    return (
      window.matchMedia('(max-width: 820px)').matches ||
      (window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1024)
    );
  }

  function applySavedWindowPosition(root) {
    const phone = root?.querySelector('.tp-phone');
    if (!phone) return;
    if (isMobileViewport()) {
      phone.classList.remove('is-positioned');
      phone.style.removeProperty('left');
      phone.style.removeProperty('top');
      phone.style.removeProperty('right');
      phone.style.removeProperty('bottom');
      return;
    }
    const position = getGlobalSettings().windowPosition || {};
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      phone.classList.remove('is-positioned');
      phone.style.removeProperty('left');
      phone.style.removeProperty('top');
      phone.style.removeProperty('right');
      phone.style.removeProperty('bottom');
      return;
    }
    const rect = phone.getBoundingClientRect();
    const x = Math.max(0, Math.min(position.x, window.innerWidth - Math.max(260, rect.width)));
    const y = Math.max(0, Math.min(position.y, window.innerHeight - Math.max(360, rect.height)));
    phone.classList.add('is-positioned');
    phone.style.left = `${x}px`;
    phone.style.top = `${y}px`;
    phone.style.right = 'auto';
    phone.style.bottom = 'auto';
  }

  function resetPhonePosition(root) {
    getGlobalSettings().windowPosition = { x: null, y: null };
    saveGlobalSettings();
    applySavedWindowPosition(root);
    showToast(root, '电脑端窗口位置已恢复默认');
  }

  function applySavedLauncherPosition(root) {
    const launcher = root?.querySelector('.tp-launcher');
    if (!launcher) return;
    if (isMobileViewport()) {
      launcher.classList.remove('is-positioned');
      launcher.style.removeProperty('left');
      launcher.style.removeProperty('top');
      launcher.style.removeProperty('right');
      launcher.style.removeProperty('bottom');
      return;
    }
    const position = getGlobalSettings().launcherPosition || {};
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      launcher.classList.remove('is-positioned');
      launcher.style.removeProperty('left');
      launcher.style.removeProperty('top');
      launcher.style.removeProperty('right');
      launcher.style.removeProperty('bottom');
      return;
    }
    const rect = launcher.getBoundingClientRect();
    const width = rect.width || 60;
    const height = rect.height || 60;
    const x = Math.max(6, Math.min(position.x, window.innerWidth - width - 6));
    const y = Math.max(6, Math.min(position.y, window.innerHeight - height - 6));
    launcher.classList.add('is-positioned');
    launcher.style.left = `${x}px`;
    launcher.style.top = `${y}px`;
    launcher.style.right = 'auto';
    launcher.style.bottom = 'auto';
  }

  function bindLauncherDragging(root) {
    const launcher = root.querySelector('.tp-launcher');
    if (!launcher) return;
    launcher.addEventListener('pointerdown', (event) => {
      if (isMobileViewport()) return;
      if (event.button !== 0) return;
      const rect = launcher.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;
      let moved = false;
      launcher.setPointerCapture?.(event.pointerId);

      const move = (moveEvent) => {
        if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return;
        moved = true;
        launcher.classList.add('is-positioned', 'is-dragging');
        const x = Math.max(6, Math.min(moveEvent.clientX - offsetX, window.innerWidth - rect.width - 6));
        const y = Math.max(6, Math.min(moveEvent.clientY - offsetY, window.innerHeight - rect.height - 6));
        launcher.style.left = `${x}px`;
        launcher.style.top = `${y}px`;
        launcher.style.right = 'auto';
        launcher.style.bottom = 'auto';
        moveEvent.preventDefault();
      };
      const finish = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        launcher.classList.remove('is-dragging');
        if (!moved) return;
        const finalRect = launcher.getBoundingClientRect();
        getGlobalSettings().launcherPosition = {
          x: Math.round(finalRect.left),
          y: Math.round(finalRect.top),
        };
        saveGlobalSettings();
        launcherDraggedRecently = true;
        window.setTimeout(() => {
          launcherDraggedRecently = false;
        }, 120);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    });
  }

  function bindPhoneDragging(root) {
    const phone = root.querySelector('.tp-phone');
    const handle = root.querySelector('.tp-status-bar');
    if (!phone || !handle) return;

    handle.addEventListener('pointerdown', (event) => {
      if (isMobileViewport()) return;
      if (event.button !== 0 || event.target.closest('button, input, select, textarea, a')) return;
      const rect = phone.getBoundingClientRect();
      const offsetX = event.clientX - rect.left;
      const offsetY = event.clientY - rect.top;
      phone.classList.add('is-positioned', 'is-dragging');
      handle.setPointerCapture?.(event.pointerId);
      event.preventDefault();

      const move = (moveEvent) => {
        const x = Math.max(0, Math.min(moveEvent.clientX - offsetX, window.innerWidth - rect.width));
        const y = Math.max(0, Math.min(moveEvent.clientY - offsetY, window.innerHeight - rect.height));
        phone.style.left = `${x}px`;
        phone.style.top = `${y}px`;
        phone.style.right = 'auto';
        phone.style.bottom = 'auto';
      };
      const finish = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', finish);
        handle.removeEventListener('pointercancel', finish);
        phone.classList.remove('is-dragging');
        const finalRect = phone.getBoundingClientRect();
        getGlobalSettings().windowPosition = {
          x: Math.round(finalRect.left),
          y: Math.round(finalRect.top),
        };
        saveGlobalSettings();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', finish);
      handle.addEventListener('pointercancel', finish);
    });
  }

  function installSillyTavernNavEntry(root) {
    if (document.getElementById(NAV_ENTRY_ID)) return true;
    const host =
      document.querySelector('#extensionsMenu') ||
      document.querySelector('#options .options-content') ||
      document.querySelector('#options .list-group') ||
      document.querySelector('#options');
    if (!host) return false;
    const entry = document.createElement('div');
    entry.id = NAV_ENTRY_ID;
    entry.className = 'tp-st-menu-entry list-group-item flex-container flexGap5 interactable';
    entry.title = '打开酒馆小手机';
    entry.setAttribute('aria-label', '打开酒馆小手机');
    entry.setAttribute('role', 'button');
    entry.tabIndex = 0;
    entry.innerHTML = `${pocketIconMarkup('tp-st-menu-entry__icon')}<span>打开酒馆小手机</span>`;
    const activate = () => openPhone(root);
    entry.addEventListener('click', activate);
    entry.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
    host.append(entry);
    return true;
  }

  function openPhone(root) {
    if (isMobileViewport()) {
      const phone = root.querySelector('.tp-phone');
      phone?.classList.remove('is-positioned');
      for (const property of ['left', 'top', 'right', 'bottom']) phone?.style.removeProperty(property);
    }
    root.classList.add('tp-root--open');
    root.querySelector('.tp-phone')?.setAttribute('aria-hidden', 'false');
    render(root);
  }

  function closePhone(root) {
    root.classList.remove('tp-root--open');
    root.querySelector('.tp-phone')?.setAttribute('aria-hidden', 'true');
    closeModal(root);
  }

  function showToast(root, message, type = 'info') {
    const toast = root.querySelector('[data-tp-toast]');
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.dataset.type = type;
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3600);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return String(value || '');
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  function modalShell(title, subtitle, body, saveAction, saveLabel = '保存') {
    return `
      <form method="dialog" class="tp-modal-card" data-tp-modal-form>
        <header><span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(
          subtitle,
        )}</small></span><button type="button" data-tp-action="close-modal">×</button></header>
        <div class="tp-modal-content">${body}</div>
        <footer><button type="button" class="tp-secondary-button" data-tp-action="close-modal">取消</button><button type="button" class="tp-primary-button" data-tp-action="${escapeAttribute(
          saveAction,
        )}">${escapeHtml(saveLabel)}</button></footer>
      </form>
    `;
  }

  function openModal(root, type, id = null) {
    const modal = root.querySelector('[data-tp-modal]');
    const body = root.querySelector('[data-tp-modal-body]');
    if (!modal || !body) return;
    ui.modal = { type, id, uploads: {} };

    if (type === 'profile') {
      const profile = getGlobalSettings().profile;
      body.innerHTML = modalShell(
        '编辑个人资料',
        '显示在通讯左上角',
        `
          ${modalInput('昵称', 'tp-modal-profile-name', profile.name)}
          ${modalInput('自己的 ID', 'tp-modal-profile-id', profile.id)}
          ${modalInput('个性签名', 'tp-modal-profile-signature', profile.signature || '', '角色可以在正文中读到')}
          ${modalImageUpload('头像', 'avatar', profile.avatar)}
        `,
        'save-profile',
      );
    } else if (type === 'contact') {
      const contact = contactById(id);
      body.innerHTML = modalShell(
        contact ? '编辑角色主页' : '新增联系人',
        contact ? '资料、头像、背景墙和专属图库都在这里管理' : '没有图片时会自动显示名字首字',
        `
          ${modalInput('角色名称', 'tp-modal-contact-name', contact?.name || '')}
          ${modalInput('角色公开 ID', 'tp-modal-contact-public-id', contact?.publicId || '', '例如 SY-0721')}
          ${modalInput('玩家备注', 'tp-modal-contact-remark', contact?.remark || '', '只有玩家修改，AI 不会更改')}
          ${modalInput('个性签名', 'tp-modal-contact-signature', contact?.signature || '', '显示在角色主页')}
          <label class="tp-field tp-field--compact"><span>默认背景墙样式</span>
            <select id="tp-modal-contact-wall">
              ${[
                ['aurora', '极光晕染'],
                ['ocean', '海雾蓝'],
                ['dusk', '落日晚霞'],
                ['forest', '松林雾'],
                ['mono', '黑白留白'],
              ]
                .map(
                  ([value, label]) =>
                    `<option value="${value}" ${
                      (contact?.backgroundStyle || 'aurora') === value ? 'selected' : ''
                    }>${label}</option>`,
                )
                .join('')}
            </select>
          </label>
          <button class="tp-secondary-button tp-full-button" type="button" data-tp-action="shuffle-contact-wall">${iconMarkup(
            'shuffle',
          )} 随机换一个默认背景</button>
          ${modalImageUpload('角色头像', 'avatar', contact?.avatar || '')}
          ${modalImageUpload('背景墙图片', 'background', contact?.background || '')}
          ${
            contact
              ? `<div class="tp-profile-edit-tools">
                  <button type="button" data-tp-action="modal-generate-contact-art" data-tp-art-kind="avatar" data-tp-contact-id="${escapeAttribute(
                    contact.id,
                  )}">${iconMarkup('appearance')}<span>AI 头像</span></button>
                  <button type="button" data-tp-action="modal-generate-contact-art" data-tp-art-kind="background" data-tp-contact-id="${escapeAttribute(
                    contact.id,
                  )}">${iconMarkup('wallpaper')}<span>AI 背景</span></button>
                  <label>${iconMarkup('gallery')}<span>专属图库</span><input hidden multiple type="file" accept="image/*" data-tp-gallery-upload data-tp-contact-id="${escapeAttribute(
                    contact.id,
                  )}" /></label>
                  <button type="button" data-tp-action="modal-choose-contact-background" data-tp-contact-id="${escapeAttribute(
                    contact.id,
                  )}">${iconMarkup('shuffle')}<span>AI 选背景</span></button>
                </div>`
              : ''
          }
        `,
        'save-contact',
        contact ? '保存' : '添加',
      );
    } else if (type === 'group') {
      body.innerHTML = modalShell(
        '新增群聊',
        '旁观群聊中 user 无法发言，角色也不知道 user 能查看',
        `
          ${modalInput('群聊名称', 'tp-modal-group-name', '')}
          <label class="tp-field tp-field--compact"><span>群聊类型</span><select id="tp-modal-group-type">
            <option value="user">玩家主动创建</option>
            <option value="system">系统创建并拉入 user</option>
            <option value="observer">旁观模式（user 不在群内）</option>
          </select></label>
          <fieldset class="tp-member-picker"><legend>选择群成员</legend>
            ${getChatState().contacts
              .map(
                (contact) =>
                  `<label><input type="checkbox" data-tp-group-member="${escapeAttribute(
                    contact.id,
                  )}" />${contactAvatarMarkup(contact, 'tiny')}<span>${escapeHtml(contact.name)}</span></label>`,
              )
              .join('')}
          </fieldset>
          ${modalImageUpload('群头像', 'avatar', '')}
        `,
        'save-group',
        '创建',
      );
    } else if (type === 'sticker') {
      body.innerHTML = modalShell(
        '新增表情包',
        '注释会帮助手机 AI 判断什么时候适合使用',
        `
          ${modalImageUpload('表情包图片', 'sticker', '')}
          ${modalInput('表情包注释', 'tp-modal-sticker-note', '', '例如：无语地盯着对方，适合轻微吐槽')}
          <label class="tp-field tp-field--compact"><span>使用范围</span>
            <select id="tp-modal-sticker-owner">
              <option value="">所有角色都可以使用</option>
              ${getChatState().contacts
                .map(
                  (contact) =>
                    `<option value="${escapeAttribute(contact.id)}">${escapeHtml(
                      contact.name,
                    )}专属</option>`,
                )
                .join('')}
            </select>
          </label>
        `,
        'save-sticker',
        '保存表情包',
      );
    } else if (type === 'preset') {
      const preset = activePresetRules().find((item) => item.id === id);
      body.innerHTML = modalShell(
        preset ? '编辑预设规则' : '新增预设规则',
        '每条规则都有独立配置窗口',
        `
          ${modalInput('规则名称', 'tp-modal-preset-name', preset?.name || '')}
          <label class="tp-field"><span>规则内容</span><textarea id="tp-modal-preset-content">${escapeHtml(
            preset?.content || '',
          )}</textarea></label>
        `,
        'save-preset',
      );
    } else if (type === 'preset-set') {
      body.innerHTML = modalShell(
        '新建一套预设',
        '新预设会单独保存，之后可以从下拉框切换',
        `${modalInput('预设名称', 'tp-modal-preset-set-name', '', '例如：安静日常、群像活跃')}`,
        'save-preset-set',
        '创建',
      );
    } else if (type === 'image-rule') {
      const entry = getGlobalSettings().imageWorldBook.entries.find((item) => item.id === id);
      body.innerHTML = modalShell(
        entry ? '编辑生图规则' : '新增生图规则',
        '每条规则会独立发送给手机主 AI',
        `
          ${modalInput('规则名称', 'tp-modal-image-rule-name', entry?.name || '')}
          <label class="tp-field"><span>规则内容</span><textarea id="tp-modal-image-rule-content">${escapeHtml(
            entry?.content || '',
          )}</textarea></label>
        `,
        'save-image-rule',
      );
    } else if (type === 'regex') {
      const rule = getGlobalSettings().regexRules.find((item) => item.id === id);
      body.innerHTML = modalShell(
        rule ? '编辑正则' : '新增正则',
        '无效表达式会被自动跳过，不会阻止手机运行',
        `
          ${modalInput('正则名称', 'tp-modal-regex-name', rule?.name || '')}
          ${modalInput('查找表达式', 'tp-modal-regex-pattern', rule?.pattern || '')}
          ${modalInput('标志', 'tp-modal-regex-flags', rule?.flags || 'gi')}
          ${modalInput('替换为', 'tp-modal-regex-replacement', rule?.replacement || '')}
          <label class="tp-field tp-field--compact"><span>处理方式</span><select id="tp-modal-regex-kind">
            <option value="replace" ${rule?.kind !== 'fold' ? 'selected' : ''}>文本替换／隐藏</option>
            <option value="fold" ${rule?.kind === 'fold' ? 'selected' : ''}>折叠手机上下文</option>
          </select></label>
        `,
        'save-regex',
      );
    }

    if (!modal.open) modal.showModal();
  }

  function modalInput(label, id, value, placeholder = '') {
    return `<label class="tp-field tp-field--compact"><span>${escapeHtml(
      label,
    )}</span><input id="${escapeAttribute(id)}" value="${escapeAttribute(value)}" placeholder="${escapeAttribute(
      placeholder,
    )}" /></label>`;
  }

  function modalImageUpload(label, kind, current) {
    return `<div class="tp-modal-upload"><span>${escapeHtml(label)}</span>
      <div data-tp-upload-preview="${escapeAttribute(kind)}">${
        current ? `<img src="${escapeAttribute(current)}" alt="${escapeAttribute(label)}预览" />` : '<b>首字占位</b>'
      }</div>
      <label class="tp-secondary-button">${iconMarkup('upload')} 从本地选择图片
        <input hidden type="file" accept="image/*" data-tp-modal-upload="${escapeAttribute(kind)}" />
      </label>
    </div>`;
  }

  function closeModal(root) {
    const modal = root.querySelector('[data-tp-modal]');
    if (modal?.open) modal.close();
    ui.modal = null;
  }

  function readModalValue(root, id) {
    return root.querySelector(`#${id}`)?.value?.trim() || '';
  }

  function saveProfileFromModal(root) {
    const settings = getGlobalSettings();
    settings.profile.name = readModalValue(root, 'tp-modal-profile-name') || '{{user}}';
    settings.profile.id = readModalValue(root, 'tp-modal-profile-id');
    settings.profile.signature = readModalValue(root, 'tp-modal-profile-signature');
    if (ui.modal?.uploads?.avatar) settings.profile.avatar = ui.modal.uploads.avatar;
    saveGlobalSettings();
    closeModal(root);
    render(root);
    showToast(root, '个人资料已保存');
  }

  function normalizeContactLookup(value) {
    return String(value || '')
      .normalize('NFKC')
      .replace(/[【】[\]〈〉《》「」『』“”"'`_\-\s]/g, '')
      .toLowerCase();
  }

  function compactLinkedCard(card) {
    let remaining = 180000;
    const entries = [];
    for (const entry of card.worldBookEntries || []) {
      if (remaining <= 0 || entries.length >= 120) break;
      const content = String(entry.content || '').slice(0, Math.min(5000, remaining));
      remaining -= content.length;
      entries.push({
        id: entry.id,
        name: String(entry.name || '').slice(0, 120),
        keys: (entry.keys || []).slice(0, 8),
        content,
      });
    }
    return {
      available: true,
      sourceId: card.sourceId,
      name: card.name,
      description: String(card.description || '').slice(0, 16000),
      personality: String(card.personality || '').slice(0, 12000),
      scenario: String(card.scenario || '').slice(0, 16000),
      firstMessage: String(card.firstMessage || '').slice(0, 12000),
      exampleMessages: String(card.exampleMessages || '').slice(0, 16000),
      creatorNotes: String(card.creatorNotes || '').slice(0, 10000),
      systemPrompt: String(card.systemPrompt || '').slice(0, 12000),
      postHistoryInstructions: String(card.postHistoryInstructions || '').slice(0, 12000),
      worldBookEntries: entries,
      linkedAt: new Date().toISOString(),
    };
  }

  function characterDetailsFromLinkedCard(name, card = getChatState().linkedCard) {
    const needle = normalizeContactLookup(name);
    if (!needle || !card) return null;
    const entries = (card.worldBookEntries || [])
      .map((entry) => {
        const exactKey = (entry.keys || []).some((key) => normalizeContactLookup(key) === needle);
        const titleMatch = normalizeContactLookup(entry.name) === needle;
        const lines = String(entry.content || '').split(/\r?\n/);
        const lineIndex = lines.findIndex((line) => normalizeContactLookup(line).includes(needle));
        const explicitName = lines.some((line) => {
          const match = line.match(/(?:姓名|名字|name)\s*[：:]\s*(.+)/i);
          return match && normalizeContactLookup(match[1]).startsWith(needle);
        });
        const score = exactKey || titleMatch ? 3 : explicitName ? 2 : lineIndex >= 0 ? 1 : 0;
        if (!score) return null;
        let snippet = '';
        if (lineIndex >= 0) {
          let end = lines.length;
          for (let index = lineIndex + 1; index < lines.length; index += 1) {
            if (/^\s*[-*]\s*(?:姓名|名字|name)\s*[：:]/i.test(lines[index])) {
              end = index;
              break;
            }
          }
          snippet = lines.slice(Math.max(0, lineIndex - 1), Math.min(end, lineIndex + 18)).join('\n');
        } else {
          snippet = String(entry.content || '');
        }
        return {
          score,
          entryName: entry.name,
          description: snippet.trim().slice(0, 5000),
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    if (!entries.length) return null;
    return {
      name,
      sourceEntryName: entries[0].entryName,
      description: entries
        .slice(0, 3)
        .map((entry) => entry.description)
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 8000),
    };
  }

  function removeLegacyAutoImports(state, card) {
    const source = String(card.sourceId || '');
    if (!source) return { contacts: 0, groups: 0 };
    const removableContacts = new Set(
      state.contacts
        .filter((contact) => {
          const sourceMatches =
            contact.sourceCharacterId === source ||
            String(contact.sourceCharacterId || '').startsWith(`${source}:`);
          const hasMessages = Boolean(state.threads[contact.id]?.messages?.length);
          const hasUserOrigin = Boolean(contact.importOrigin);
          return sourceMatches && !hasMessages && !hasUserOrigin;
        })
        .map((contact) => contact.id),
    );
    const removableGroups = new Set(
      state.groups
        .filter(
          (group) =>
            group.sourceCharacterId === source &&
            !state.threads[group.id]?.messages?.length &&
            !group.importOrigin,
        )
        .map((group) => group.id),
    );
    state.contacts = state.contacts.filter((contact) => !removableContacts.has(contact.id));
    state.groups = state.groups.filter((group) => !removableGroups.has(group.id));
    for (const id of [...removableContacts, ...removableGroups]) {
      delete state.threads[id];
      delete state.drafts[id];
    }
    for (const group of state.groups) {
      group.memberIds = (group.memberIds || []).filter((id) => !removableContacts.has(id));
    }
    return { contacts: removableContacts.size, groups: removableGroups.size };
  }

  async function importCurrentCharacter(root) {
    const card = currentCharacterCard(true);
    if (!card.available) {
      showToast(root, '当前没有可读取的卡面，请先在 SillyTavern 中打开一个聊天', 'error');
      return;
    }
    if (cardImportBusy) return;
    cardImportBusy = true;
    render(root);
    try {
      const state = getChatState();
      const removed = removeLegacyAutoImports(state, card);
      state.linkedCard = compactLinkedCard(card);
      saveChatState();
      render(root);
      const cleaned = removed.contacts + removed.groups;
      showToast(
        root,
        cleaned
          ? `已连接卡面“${card.name}”，并清理 ${cleaned} 个旧版空白误导入项目`
          : `已连接卡面“${card.name}”；没有自动创建联系人或群聊`,
      );
    } finally {
      cardImportBusy = false;
      render(root);
    }
  }

  function saveContactFromModal(root) {
    const name = readModalValue(root, 'tp-modal-contact-name');
    if (!name) {
      showToast(root, '请先填写角色名称', 'error');
      return;
    }
    const state = getChatState();
    const existing = contactById(ui.modal?.id);
    let savedId = existing?.id || '';
    const signature = readModalValue(root, 'tp-modal-contact-signature');
    const publicId = readModalValue(root, 'tp-modal-contact-public-id');
    const remark = readModalValue(root, 'tp-modal-contact-remark');
    const backgroundStyle = root.querySelector('#tp-modal-contact-wall')?.value || 'aurora';
    const uploadedAvatar = ui.modal?.uploads?.avatar || '';
    const uploadedBackground = ui.modal?.uploads?.background || '';
    const linkedCard = state.linkedCard;
    const linkedDetails = characterDetailsFromLinkedCard(name, linkedCard);
    if (existing) {
      existing.name = name;
      existing.initial = name.slice(0, 1);
      existing.signature = signature;
      existing.publicId = publicId || existing.publicId;
      existing.remark = remark;
      existing.backgroundStyle = backgroundStyle;
      if (linkedDetails && linkedCard) {
        existing.sourceCharacterId = `${linkedCard.sourceId || linkedCard.name}:${name}`;
        existing.characterCard = {
          ...linkedCard,
          focusCharacter: name,
          focusDescription: linkedDetails.description,
          sourceEntryName: linkedDetails.sourceEntryName,
        };
        existing.importOrigin ||= 'manual';
      }
      if (uploadedAvatar) {
        existing.avatar = uploadedAvatar;
        setContactArtStatus(existing, 'avatar', '');
      }
      if (uploadedBackground) {
        existing.background = uploadedBackground;
        setContactArtStatus(existing, 'background', '');
      }
    } else {
      const id = makeId('contact');
      savedId = id;
      state.contacts.push({
        id,
        name,
        initial: name.slice(0, 1),
        color: ['#536fa8', '#6d557f', '#517b70', '#98636a'][state.contacts.length % 4],
        signature,
        publicId: publicId || `ID-${String(Date.now()).slice(-6)}`,
        remark,
        avatar: uploadedAvatar,
        background: uploadedBackground,
        backgroundStyle,
        artStatus: { avatar: '', background: '' },
        needsIdentityArt: !uploadedAvatar,
        sourceCharacterId:
          linkedDetails && linkedCard ? `${linkedCard.sourceId || linkedCard.name}:${name}` : '',
        characterCard:
          linkedDetails && linkedCard
            ? {
                ...linkedCard,
                focusCharacter: name,
                focusDescription: linkedDetails.description,
                sourceEntryName: linkedDetails.sourceEntryName,
              }
            : null,
        importOrigin: 'manual',
      });
      state.threads[id] = { messages: [] };
    }
    saveChatState();
    closeModal(root);
    render(root);
    showToast(
      root,
      linkedDetails
        ? `${existing ? '已更新' : '已添加'}“${name}”，并关联卡面中的角色设定`
        : `${existing ? '已更新' : '已添加'}联系人“${name}”`,
    );
    const settings = getGlobalSettings();
    if (
      !existing &&
      settings.phoneApi.enabled &&
      settings.imageGeneration.enabled &&
      settings.imageGeneration.autoContactArt
    ) {
      window.setTimeout(async () => {
        await generateContactArt(root, savedId, 'avatar');
        await generateContactArt(root, savedId, 'background');
      }, 80);
    }
  }

  function acceptFriendRequest(root, requestId) {
    const state = getChatState();
    const request = state.friendRequests.find((item) => item.id === requestId);
    if (!request) return;
    let contact = state.contacts.find(
      (item) => normalizeContactLookup(item.name) === normalizeContactLookup(request.name),
    );
    let created = false;
    if (!contact) {
      const linkedDetails = characterDetailsFromLinkedCard(request.name, state.linkedCard);
      const id = makeId('contact');
      contact = {
        id,
        name: request.name,
        initial: request.name.slice(0, 1),
        color: ['#78b7ac', '#b59bc7', '#94aeda', '#d39aa6'][state.contacts.length % 4],
        signature: String(request.signature || '').slice(0, 160),
        publicId: String(request.publicId || `ID-${String(Date.now()).slice(-6)}`).slice(0, 60),
        remark: '',
        avatar: request.avatar || '',
        background: '',
        backgroundStyle: ['aurora', 'ocean', 'dusk', 'forest'][state.contacts.length % 4],
        artStatus: { avatar: '', background: '' },
        needsIdentityArt: !request.avatar,
        sourceCharacterId: state.linkedCard
          ? `${state.linkedCard.sourceId || state.linkedCard.name}:${request.name}`
          : '',
        characterCard:
          linkedDetails && state.linkedCard
            ? {
                ...state.linkedCard,
                focusCharacter: request.name,
                focusDescription: linkedDetails.description,
                sourceEntryName: linkedDetails.sourceEntryName,
              }
            : null,
        importOrigin: 'friend-request',
      };
      state.contacts.push(contact);
      state.threads[id] = { messages: [] };
      created = true;
    }
    state.friendRequests = state.friendRequests.filter((item) => item.id !== requestId);
    state.dismissedFriendRequestKeys = state.dismissedFriendRequestKeys.filter(
      (key) => key !== normalizeContactLookup(request.name),
    );
    addPendingEvent({
      type: 'friend-added',
      actorId: contact.id,
      actorName: contact.name,
      text: `user 通过了 ${contact.name} 的好友申请`,
    });
    saveChatState();
    render(root);
    showToast(root, created ? `已通过“${contact.name}”的好友申请` : `“${contact.name}”已经是联系人`);

    const settings = getGlobalSettings();
    if (
      created &&
      settings.phoneApi.enabled &&
      settings.imageGeneration.enabled &&
      settings.imageGeneration.autoContactArt
    ) {
      window.setTimeout(() => generateContactArt(root, contact.id, 'avatar'), 80);
    }
  }

  function rejectFriendRequest(root, requestId) {
    const state = getChatState();
    const request = state.friendRequests.find((item) => item.id === requestId);
    if (!request) return;
    const key = normalizeContactLookup(request.name);
    state.friendRequests = state.friendRequests.filter((item) => item.id !== requestId);
    if (key && !state.dismissedFriendRequestKeys.includes(key)) {
      state.dismissedFriendRequestKeys.push(key);
      state.dismissedFriendRequestKeys = state.dismissedFriendRequestKeys.slice(-80);
    }
    addPendingEvent({
      type: 'friend-request-rejected',
      actorName: request.name,
      text: `user 没有通过 ${request.name} 的好友申请`,
    });
    saveChatState();
    render(root);
    showToast(root, `已拒绝“${request.name}”的好友申请`);
  }

  function saveGroupFromModal(root) {
    const name = readModalValue(root, 'tp-modal-group-name');
    const memberIds = [...root.querySelectorAll('[data-tp-group-member]:checked')].map(
      (input) => input.dataset.tpGroupMember,
    );
    if (!name || memberIds.length < 2) {
      showToast(root, '请填写群聊名称，并至少选择两位角色', 'error');
      return;
    }
    const state = getChatState();
    const id = makeId('group');
    const type = root.querySelector('#tp-modal-group-type')?.value || 'user';
    state.groups.push({
      id,
      name,
      initial: name.slice(0, 1),
      color: ['#536fa8', '#6d557f', '#517b70', '#98636a'][state.groups.length % 4],
      type,
      memberIds,
      signature: type === 'observer' ? '旁观模式 · 群成员不知道你能看见' : `${memberIds.length} 位角色`,
      avatar: ui.modal?.uploads?.avatar || '',
    });
    state.threads[id] = { messages: [] };
    saveChatState();
    closeModal(root);
    ui.activeGroupId = id;
    render(root);
    showToast(root, `群聊“${name}”已创建`);
  }

  function saveStickerFromModal(root) {
    const url = ui.modal?.uploads?.sticker || '';
    const note = readModalValue(root, 'tp-modal-sticker-note');
    if (!url || !note) {
      showToast(root, '请选择表情包图片并填写注释', 'error');
      return;
    }
    getChatState().stickers.unshift({
      id: makeId('sticker'),
      url,
      note,
      ownerId: root.querySelector('#tp-modal-sticker-owner')?.value || '',
      createdAt: new Date().toISOString(),
    });
    saveChatState();
    closeModal(root);
    render(root);
    showToast(root, '表情包已保存，手机 AI 可以按注释选择');
  }

  function savePresetFromModal(root) {
    const name = readModalValue(root, 'tp-modal-preset-name');
    const content = readModalValue(root, 'tp-modal-preset-content');
    if (!name || !content) {
      showToast(root, '规则名称和内容都不能为空', 'error');
      return;
    }
    const settings = getGlobalSettings();
    const rules = activePresetRules(settings);
    const existing = rules.find((item) => item.id === ui.modal?.id);
    if (existing) {
      existing.name = name;
      existing.content = content;
    } else {
      rules.push({ id: makeId('preset'), name, content, enabled: true });
    }
    settings.presets = rules;
    saveGlobalSettings();
    closeModal(root);
    render(root);
  }

  function savePresetSetFromModal(root) {
    const name = readModalValue(root, 'tp-modal-preset-set-name');
    if (!name) {
      showToast(root, '请先填写预设名称', 'error');
      return;
    }
    const settings = getGlobalSettings();
    const id = makeId('preset-set');
    settings.presetLibrary.push({
      id,
      name,
      rules: clone(activePresetRules(settings)),
    });
    settings.activePresetId = id;
    settings.presets = activePresetRules(settings);
    saveGlobalSettings();
    closeModal(root);
    render(root);
    showToast(root, `已新建预设“${name}”`);
  }

  function saveImageRuleFromModal(root) {
    const name = readModalValue(root, 'tp-modal-image-rule-name');
    const content = readModalValue(root, 'tp-modal-image-rule-content');
    if (!name || !content) {
      showToast(root, '规则名称和内容都不能为空', 'error');
      return;
    }
    const entries = getGlobalSettings().imageWorldBook.entries;
    const existing = entries.find((item) => item.id === ui.modal?.id);
    if (existing) Object.assign(existing, { name, content });
    else entries.push({ id: makeId('image-rule'), name, content, enabled: true });
    saveGlobalSettings();
    closeModal(root);
    render(root);
  }

  function saveRegexFromModal(root) {
    const name = readModalValue(root, 'tp-modal-regex-name');
    const pattern = readModalValue(root, 'tp-modal-regex-pattern');
    if (!name || !pattern) {
      showToast(root, '正则名称和查找表达式不能为空', 'error');
      return;
    }
    const flags = readModalValue(root, 'tp-modal-regex-flags') || 'gi';
    try {
      new RegExp(pattern, flags);
    } catch (error) {
      showToast(root, `正则无效：${error.message}`, 'error');
      return;
    }
    const settings = getGlobalSettings();
    const existing = settings.regexRules.find((item) => item.id === ui.modal?.id);
    const value = {
      name,
      pattern,
      flags,
      replacement: readModalValue(root, 'tp-modal-regex-replacement'),
      kind: root.querySelector('#tp-modal-regex-kind')?.value || 'replace',
      enabled: true,
    };
    if (existing) Object.assign(existing, value);
    else settings.regexRules.push({ id: makeId('regex'), ...value });
    saveGlobalSettings();
    closeModal(root);
    render(root);
  }

  function queueMessage(root, threadId, kind = 'contact') {
    const state = getChatState();
    const text = String(state.drafts[threadId] || '').trim();
    if (!text) {
      showToast(root, '先写一条消息', 'error');
      return;
    }
    if (!state.threads[threadId]) state.threads[threadId] = { messages: [] };
    state.threads[threadId].messages.push({
      id: makeId('message'),
      author: 'user',
      text,
      time: nowTime(),
      status: 'queued',
    });
    state.drafts[threadId] = '';
    saveChatState();
    render(root);
    showToast(root, kind === 'group' ? '群聊消息已进入待处理队列' : '消息已进入待处理队列');
  }

  function recallMessage(root, threadId, messageId) {
    const message = getChatState().threads[threadId]?.messages?.find((item) => item.id === messageId);
    if (!message || message.author !== 'user' || message.status === 'recalled') return;
    message.status = 'recall-queued';
    ui.messageMenuId = '';
    saveChatState();
    render(root);
    showToast(root, '撤回操作会在你选择处理方式后让角色看见');
  }

  function toggleLike(root, feedId) {
    const state = getChatState();
    const item = state.feed.find((entry) => entry.id === feedId);
    if (!item) return;
    item.likes ||= [];
    const liked = !item.likes.includes('user');
    item.likes = liked ? [...item.likes, 'user'] : item.likes.filter((id) => id !== 'user');
    const existing = state.pendingLikes.find((entry) => entry.feedId === feedId);
    if (existing) existing.liked = liked;
    else state.pendingLikes.push({ id: makeId('like'), type: 'like', feedId, liked });
    saveChatState();
    render(root);
  }

  function stagePost(root) {
    const state = getChatState();
    const text = String(state.feedDraft || '').trim();
    if (!text) {
      showToast(root, '先写一点动态内容', 'error');
      return;
    }
    state.feed.unshift({
      id: makeId('feed'),
      authorId: 'user',
      text,
      time: nowLabel(),
      images: [],
      likes: [],
      comments: [],
      status: 'queued',
    });
    state.feedDraft = '';
    ui.feedComposerOpen = false;
    saveChatState();
    render(root);
    showToast(root, '动态已进入待处理队列');
  }

  function stageComment(root, feedId) {
    const state = getChatState();
    const text = String(state.commentDrafts[feedId] || '').trim();
    const item = state.feed.find((entry) => entry.id === feedId);
    if (!text || !item) {
      showToast(root, '先写一条评论', 'error');
      return;
    }
    item.comments ||= [];
    item.comments.push({
      id: makeId('comment'),
      authorId: 'user',
      text,
      status: 'queued',
    });
    state.commentDrafts[feedId] = '';
    saveChatState();
    render(root);
    showToast(root, '评论已进入待处理队列');
  }

  function collectDraftBatch() {
    const state = getChatState();
    const messages = [];
    for (const [threadId, thread] of Object.entries(state.threads)) {
      for (const message of thread.messages) {
        if (message.author === 'user' && ['queued', 'draft'].includes(message.status)) {
          const group = groupById(threadId);
          messages.push({
            id: message.id,
            type: group ? 'group-message' : 'message',
            ...(group ? { groupId: threadId } : { contactId: threadId }),
            text: message.text,
          });
        } else if (message.author === 'user' && message.status === 'recall-queued') {
          const group = groupById(threadId);
          messages.push({
            id: message.id,
            type: 'recall',
            ...(group ? { groupId: threadId } : { contactId: threadId }),
            text: message.text,
          });
        }
      }
    }
    const posts = state.feed
      .filter((item) => item.authorId === 'user' && ['queued', 'draft'].includes(item.status))
      .map((item) => ({ id: item.id, type: 'post', text: item.text }));
    const comments = state.feed.flatMap((item) =>
      (item.comments || [])
        .filter((comment) => comment.authorId === 'user' && ['queued', 'draft'].includes(comment.status))
        .map((comment) => ({ id: comment.id, type: 'comment', feedId: item.id, text: comment.text })),
    );
    return [...messages, ...posts, ...comments, ...state.pendingLikes];
  }

  function markBatchSent(batch) {
    const ids = new Set(batch.map((item) => item.id));
    const state = getChatState();
    for (const thread of Object.values(state.threads)) {
      for (const message of thread.messages) {
        if (ids.has(message.id)) {
          message.status = message.status === 'recall-queued' ? 'recalled' : 'sent';
        }
      }
    }
    state.pendingLikes = state.pendingLikes.filter((item) => !ids.has(item.id));
    for (const item of state.feed) {
      if (ids.has(item.id)) item.status = 'sent';
      for (const comment of item.comments || []) {
        if (ids.has(comment.id)) comment.status = 'sent';
      }
    }
  }

  function recentStoryMessages() {
    const context = getContext();
    const count = Math.max(1, Math.min(50, Number(getGlobalSettings().contextTurns) || 1));
    if (!Array.isArray(context?.chat)) return [];
    return context.chat.slice(-count).map((message, index) => ({
      index: context.chat.length - count + index,
      role: message.is_user ? 'user' : 'assistant',
      name: message.name || (message.is_user ? context.name1 : context.name2),
      content: String(message.mes || '').slice(0, 12000),
    }));
  }

  function recentPhoneHistory() {
    const state = getChatState();
    const history = [];
    for (const contact of state.contacts) {
      const messages = state.threads[contact.id]?.messages?.slice(-8) || [];
      history.push({
        contact: {
          id: contact.id,
          name: contact.name,
          publicId: contact.publicId,
          remark: contact.remark,
          signature: contact.signature,
          hasAvatar: Boolean(contact.avatar),
          hasBackground: Boolean(contact.background),
        },
        messages: messages.map((message) => ({
          author: message.author,
          text: message.text,
          status: message.status,
        })),
      });
    }
    for (const group of state.groups) {
      history.push({
        group: {
          id: group.id,
          name: group.name,
          type: group.type,
          memberIds: group.memberIds,
        },
        messages: (state.threads[group.id]?.messages || []).slice(-12).map((message) => ({
          author: message.author,
          authorId: message.authorId,
          text: message.text,
          status: message.status,
        })),
      });
    }
    return history;
  }

  function coordinatorSystemPrompt(purpose) {
    const settings = getGlobalSettings();
    const rules = activePresetRules(settings)
      .filter((preset) => preset.enabled)
      .map((preset, index) => `${index + 1}. ${preset.name}：${preset.content}`)
      .join('\n');
    const imageBook =
      settings.imageGeneration.enabled &&
      (purpose !== 'story' || settings.imageGeneration.autoAfterStory)
      ? settings.imageWorldBook.entries
          .filter((entry) => entry.enabled)
          .map((entry) => `【${entry.name}】${entry.content}`)
          .join('\n')
      : '本次任务不启用 AI 生图：不得输出任何 IMAGE 标记，也不要为头像、背景或动态请求生图。';
    return `你是“小手机主 AI”，统一统筹所有角色的线上行动。你不是正文叙事者。

当前任务：${
      purpose === 'summary-range'
        ? '只总结指定楼层范围，返回一份可以直接写入摘要框的精简总结'
        : purpose === 'contact-art'
          ? '根据角色人设为指定角色编写头像或背景墙图片提示词'
          : purpose === 'choose-background'
            ? '观察候选图片，为指定角色选择最符合其审美和人设的一张背景墙'
        : purpose === 'test'
          ? '只验证接口和格式是否正常；所有行动数组保持为空，不要生成总结或图片'
          : '判断角色是否需要发送消息、回复、评论、发布动态或请求生图'
    }。

必须遵守的预设规则：
${rules || '没有启用的规则。'}

生图世界书：
${imageBook}

普通统筹任务必须输出一个 JSON 对象，格式如下：
{
  "messages": [{"contactId":"角色ID","text":"角色发给 user 的消息","stickerId":"可选的表情包ID"}],
  "groupMessages": [{"groupId":"群聊ID","authorId":"角色ID","text":"群聊消息","stickerId":"可选的表情包ID"}],
  "recalls": [{"contactId或groupId":"对应ID","messageId":"要撤回的角色消息ID"}],
  "posts": [{"authorId":"角色ID","text":"动态正文"}],
  "comments": [{"feedId":"动态ID","authorId":"角色ID","text":"评论"}],
  "groups": [{"name":"群名","type":"system或observer","memberIds":["角色ID"],"evidenceQuote":"从 recentStory 原样复制、能证明建群或群聊存在的短句"}],
  "friendRequests": [{"name":"角色真实姓名","reason":"角色展示给 user 的申请理由","signature":"可选的个性签名","publicId":"可选的公开ID","evidenceQuote":"从 recentStory 原样复制、能证明双方已经相识的短句"}],
  "profileUpdates": [{"contactId":"角色ID","publicId":"极低频修改","signature":"可选","avatarGalleryId":null,"backgroundGalleryId":null}],
  "imageJobs": [{"authorId":"角色ID","destination":"gallery或dynamic或avatar或background","prompt":"完整生图提示词"}],
  "summary": null
}

指定楼层总结任务输出：
{"summary":"合并旧总结和新内容后的精简总结"}

通讯关系是硬性边界：
1. 卡面或世界书里出现过角色，不代表 user 认识她，也不代表双方有联系方式。
2. 不在 contacts 中的角色不能直接发送消息、发布可被 user 看见的好友动态或被加入群聊。
3. 只有 recentStory 已明确显示该角色和 user 真实见过、交流过，并且此刻有合理动机建立手机联系时，才可写入 friendRequests。
4. evidenceQuote 必须从 recentStory 原样摘录，不能编造；证据不足时 friendRequests 必须为空。
5. 好友申请只是一项等待玩家确认的申请。系统不得在玩家确认前自动创建联系人。
6. 仅仅出现在开场介绍、角色名单、世界书条目或旁白设定中，不构成相识证据。
7. groups 只能使用已经存在于 contacts 中的 memberIds，并且正文必须明确发生了建群、拉群或存在该群聊；不能因为卡面是多人卡就创建同名群聊。

没有合理行动时数组必须为空。不得让不存在的角色行动。不得把解释性文字写在 JSON 外面。
contact-art 任务必须在 imageJobs 中返回且只返回一个任务，authorId 必须是指定联系人，destination 必须与请求的头像或背景一致；不要等待下一轮正文。
如果生图总开关已开启且确实需要图片，优先填写 JSON 的 imageJobs；也兼容在 JSON 后额外输出完整标签：
[IMAGE]{"authorId":"角色ID","destination":"gallery或dynamic或avatar或background","prompt":"生图提示词"}[/IMAGE]

普通剧情任务没有 imageJobs 且没有完整标签时不得触发生图；contact-art 是用户明确发起的任务，即使主 AI 漏掉 imageJobs，系统也会使用角色资料生成保底提示词。`;
  }

  function coordinatorUserPayload(purpose, extra = {}) {
    const state = getChatState();
    return {
      purpose,
      userProfile: getGlobalSettings().profile,
      characterCard: state.linkedCard || currentCharacterCard(true),
      cardConnection: state.linkedCard
        ? {
            name: state.linkedCard.name,
            sourceId: state.linkedCard.sourceId,
            linkedAt: state.linkedCard.linkedAt,
          }
        : null,
      contacts: state.contacts.map((contact) => ({
        id: contact.id,
        name: contact.name,
        publicId: contact.publicId,
        remark: contact.remark,
        signature: contact.signature,
        backgroundStyle: contact.backgroundStyle,
        hasAvatar: Boolean(contact.avatar),
        hasBackground: Boolean(contact.background),
        characterCard: contact.characterCard || null,
      })),
      groups: state.groups,
      pendingFriendRequests: state.friendRequests,
      dismissedFriendRequestKeys: state.dismissedFriendRequestKeys,
      availableStickers: state.stickers.map((sticker) => ({
        id: sticker.id,
        note: sticker.note,
        ownerId: sticker.ownerId || '',
      })),
      historicalSummary: summaryText(state),
      recentStory: recentStoryMessages(),
      phoneHistory: recentPhoneHistory(),
      currentFeed: state.feed.slice(0, 8),
      deferredSinceLastPhoneRun: state.deferredForPhone,
      ...extra,
    };
  }

  function apiEndpoint(baseUrl, suffix) {
    const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (clean.endsWith(suffix)) return clean;
    return `${clean}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
  }

  function timeoutMessage(label, timeoutMs) {
    return `${label}在 ${Math.round(timeoutMs / 1000)} 秒内没有响应。请检查接口地址、网络、中转站状态或把超时时间调大。`;
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 20000, label = '接口') {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error(timeoutMessage(label, timeoutMs));
      if (error instanceof TypeError) {
        throw new Error(`${label}无法访问。请检查 URL、HTTPS/CORS 设置或中转站是否允许浏览器请求。`);
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function fetchOpenAiModels(baseUrl, key, timeoutMs, label) {
    const context = getContext();
    if (context?.getRequestHeaders) {
      const response = await fetchWithTimeout(
        '/api/backends/chat-completions/status',
        {
          method: 'POST',
          headers: context.getRequestHeaders(),
          body: JSON.stringify({
            chat_completion_source: 'custom',
            custom_url: String(baseUrl).trim().replace(/\/+$/, ''),
            custom_include_headers: `Authorization: "Bearer ${key}"`,
          }),
        },
        timeoutMs,
        label,
      );
      const data = await response.json().catch(() => ({}));
      if (data?.error) throw new Error(data.error.message || JSON.stringify(data.error));
      if (!response.ok) throw new Error(`${label}返回 ${response.status}`);
      return data;
    }

    const response = await fetchWithTimeout(
      apiEndpoint(baseUrl, '/models'),
      { headers: { Authorization: `Bearer ${key}` } },
      timeoutMs,
      label,
    );
    if (!response.ok) throw new Error(`${label}返回 ${response.status}`);
    return response.json();
  }

  async function promiseWithTimeout(promise, timeoutMs, label = '接口') {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = window.setTimeout(() => reject(new Error(timeoutMessage(label, timeoutMs))), timeoutMs);
        }),
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function extractResponseText(result) {
    if (typeof result === 'string') return result;
    if (typeof result?.content === 'string') return result.content;
    if (typeof result?.text === 'string') return result.text;
    if (typeof result?.message?.content === 'string') return result.message.content;
    return '';
  }

  async function requestPhoneAi(purpose, extra = {}) {
    const settings = getGlobalSettings().phoneApi;
    const payload = coordinatorUserPayload(purpose, extra);
    const visionCandidates = Array.isArray(extra.visionCandidates) ? extra.visionCandidates : [];
    delete payload.visionCandidates;
    const userContent = visionCandidates.length
      ? [
          { type: 'text', text: JSON.stringify(payload) },
          ...visionCandidates
            .filter((item) => item.url)
            .map((item) => ({
              type: 'image_url',
              image_url: { url: item.url, detail: 'low' },
            })),
        ]
      : JSON.stringify(payload);
    const messages = [
      { role: 'system', content: coordinatorSystemPrompt(purpose) },
      { role: 'user', content: userContent },
    ];

    if (!settings.enabled) throw new Error('请先在“关于 → 接口”中启用手机主 AI。');

    const timeoutMs = Math.min(180, Math.max(10, Number(settings.timeoutSeconds) || 45)) * 1000;
    const maxTokens =
      purpose === 'test'
        ? 256
        : Math.min(30000, Math.max(256, Number(settings.maxTokens) || 4096));

    if (settings.transport === 'profile') {
      const service = getContext()?.ConnectionManagerRequestService;
      if (!service || !settings.profileId) throw new Error('请选择一个可用的酒馆连接预设。');
      const result = await promiseWithTimeout(
        service.sendRequest(
          settings.profileId,
          messages,
          maxTokens,
          {
            stream: false,
            extractData: true,
            includePreset: true,
            includeInstruct: true,
          },
          { temperature: Number(settings.temperature) || 0.8 },
        ),
        timeoutMs,
        '酒馆连接预设',
      );
      return extractResponseText(result);
    }

    const key = getSessionSecret('phone');
    if (!settings.url || !settings.model || !key) {
      throw new Error('自定义手机 API 的地址、模型和本次会话密钥都必须填写。');
    }

    const context = getContext();
    const useTavernProxy = Boolean(context?.getRequestHeaders);
    const response = await fetchWithTimeout(
      useTavernProxy ? '/api/backends/chat-completions/generate' : apiEndpoint(settings.url, '/chat/completions'),
      {
        method: 'POST',
        headers: useTavernProxy
          ? context.getRequestHeaders()
          : { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          ...(useTavernProxy
            ? {
                chat_completion_source: 'custom',
                custom_url: String(settings.url).trim().replace(/\/+$/, ''),
                custom_include_headers: `Authorization: "Bearer ${key}"`,
              }
            : {}),
          model: settings.model,
          messages,
          temperature: Number(settings.temperature) || 0.8,
          max_tokens: maxTokens,
          stream: false,
        }),
      },
      timeoutMs,
      '手机主 AI',
    );

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error(`手机 API 返回 ${response.status}：${detail}`);
    }

    const data = await response.json();
    if (data?.error) {
      throw new Error(`手机 API 返回错误：${data.error.message || JSON.stringify(data.error)}`);
    }
    return String(data?.choices?.[0]?.message?.content || '');
  }

  function extractImageJobs(rawText) {
    const jobs = [];
    const textWithoutTags = String(rawText || '').replace(IMAGE_TAG_PATTERN, (_, content) => {
      const value = String(content || '').trim();
      if (!value) return '';
      try {
        const parsed = JSON.parse(value);
        if (parsed.prompt) jobs.push(parsed);
      } catch {
        jobs.push({ authorId: '', destination: 'gallery', prompt: value });
      }
      return '';
    });
    return { jobs, textWithoutTags };
  }

  function parseJsonLoose(text) {
    const cleaned = applyRegexRules(text)
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('手机 AI 没有返回可识别的 JSON。');
    return JSON.parse(cleaned.slice(start, end + 1));
  }

  function parseCoordinatorResponse(rawText) {
    const { jobs, textWithoutTags } = extractImageJobs(rawText);
    const data = parseJsonLoose(textWithoutTags);
    return {
      messages: Array.isArray(data.messages) ? data.messages : [],
      groupMessages: Array.isArray(data.groupMessages) ? data.groupMessages : [],
      recalls: Array.isArray(data.recalls) ? data.recalls : [],
      posts: Array.isArray(data.posts) ? data.posts : [],
      comments: Array.isArray(data.comments) ? data.comments : [],
      groups: Array.isArray(data.groups) ? data.groups : [],
      friendRequests: Array.isArray(data.friendRequests) ? data.friendRequests : [],
      profileUpdates: Array.isArray(data.profileUpdates) ? data.profileUpdates : [],
      summary: typeof data.summary === 'string' ? data.summary : null,
      imageJobs: [
        ...(Array.isArray(data.imageJobs) ? data.imageJobs : []),
        ...jobs,
      ],
    };
  }

  function simulateCoordinator(purpose, extra) {
    const state = getChatState();
    const emptyResult = {
      messages: [],
      groupMessages: [],
      recalls: [],
      posts: [],
      comments: [],
      groups: [],
      friendRequests: [],
      profileUpdates: [],
      summary: null,
      imageJobs: [],
    };
    if (purpose === 'summary-range') {
      const contactNames = state.contacts.map((contact) => contact.name).join('、');
      return {
        ...emptyResult,
        summary:
          `第 ${extra.startFloor ?? 0} 楼到第 ${extra.endFloor ?? 0} 楼的演示摘要：当前联系人包括${contactNames}。连接真实手机主 AI 后，这里会根据指定楼层重新整理剧情。`,
      };
    }
    if (purpose === 'contact-art') {
      const contact = contactById(extra.contactId);
      return {
        ...emptyResult,
        imageJobs: [
          {
            authorId: contact?.id || '',
            destination: extra.artKind === 'background' ? 'background' : 'avatar',
            prompt:
              extra.artKind === 'background'
                ? `${contact?.name || '角色'}会为自己选择的个人主页背景墙，符合其性格与生活环境`
                : `${contact?.name || '角色'}会选择作为社交头像的自然照片，符合其人设与审美`,
          },
        ],
      };
    }
    if (purpose === 'choose-background') {
      return {
        ...emptyResult,
        profileUpdates: extra.visionCandidates?.[0]
          ? [{ contactId: extra.contactId, backgroundGalleryId: extra.visionCandidates[0].id }]
          : [],
      };
    }

    const replies = (extra.batch || [])
      .filter((item) => item.type === 'message')
      .map((item, index) => ({
        contactId: item.contactId,
        text: index % 2 === 0 ? '看到了，我晚一点再和你说。' : '好，我记住了。',
      }));
    const groupMessages = (extra.batch || [])
      .filter((item) => item.type === 'group-message')
      .map((item) => ({
        groupId: item.groupId,
        authorId: groupById(item.groupId)?.memberIds?.[0],
        text: '我看到了，晚一点在群里继续说。',
      }));
    return { ...emptyResult, messages: replies, groupMessages };
  }

  function addPendingEvent(event) {
    getChatState().pendingEvents.push({
      id: makeId('event'),
      createdAt: new Date().toISOString(),
      ...event,
    });
  }

  function storyEvidenceIsValid(evidenceQuote) {
    const evidence = String(evidenceQuote || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (evidence.length < 6 || evidence.length > 160) return false;
    const story = recentStoryMessages()
      .map((message) => message.content)
      .join('\n')
      .replace(/\s+/g, ' ');
    return story.includes(evidence);
  }

  function friendRequestEvidenceIsValid(request) {
    const name = String(request?.name || '').trim();
    if (!name || !storyEvidenceIsValid(request.evidenceQuote)) return false;
    if (
      /^(世界观|角色速览|速览|设定|规则|系统|MVU|变量|输出格式|初始化)$/i.test(
        name,
      )
    ) {
      return false;
    }
    const story = recentStoryMessages()
      .map((message) => message.content)
      .join('\n')
      .replace(/\s+/g, ' ');
    return normalizeContactLookup(story).includes(normalizeContactLookup(name));
  }

  async function applyCoordinatorResult(result, options = {}) {
    const state = getChatState();
    for (const message of result.messages) {
      const contact = contactById(message.contactId);
      const stickerCandidate = stickerById(message.stickerId);
      const sticker =
        stickerCandidate && (!stickerCandidate.ownerId || stickerCandidate.ownerId === contact?.id)
          ? stickerCandidate
          : null;
      if (!contact || (!String(message.text || '').trim() && !sticker)) continue;
      state.threads[contact.id] ||= { messages: [] };
      const text = applyRegexRules(message.text);
      state.threads[contact.id].messages.push({
        id: makeId('message'),
        author: 'contact',
        text,
        stickerId: sticker ? message.stickerId : '',
        time: nowTime(),
        status: 'sent',
      });
      addPendingEvent({
        type: 'message',
        actorId: contact.id,
        actorName: contact.name,
        text: text || `[表情包：${sticker.note}]`,
      });
    }

    for (const message of result.groupMessages || []) {
      const group = groupById(message.groupId);
      const contact = contactById(message.authorId);
      const stickerCandidate = stickerById(message.stickerId);
      const sticker =
        stickerCandidate && (!stickerCandidate.ownerId || stickerCandidate.ownerId === contact?.id)
          ? stickerCandidate
          : null;
      if (
        !group ||
        !contact ||
        !(group.memberIds || []).includes(contact.id) ||
        (!String(message.text || '').trim() && !sticker)
      ) continue;
      const text = applyRegexRules(message.text);
      state.threads[group.id] ||= { messages: [] };
      state.threads[group.id].messages.push({
        id: makeId('message'),
        author: 'contact',
        authorId: contact.id,
        text,
        stickerId: sticker ? message.stickerId : '',
        time: nowTime(),
        status: 'sent',
      });
      addPendingEvent({
        type: 'group-message',
        channel: 'group',
        actorId: contact.id,
        actorName: contact.name,
        target: group.name,
        text: text || `[表情包：${sticker.note}]`,
      });
    }

    for (const recall of result.recalls || []) {
      const threadId = recall.groupId || recall.contactId;
      const message = state.threads[threadId]?.messages?.find((item) => item.id === recall.messageId);
      if (!message || message.author !== 'contact') continue;
      message.status = 'recalled';
      addPendingEvent({
        type: 'recall',
        actorId: message.authorId || recall.contactId,
        actorName: contactName(message.authorId || recall.contactId),
        target: groupById(threadId)?.name || contactName(threadId),
        text: '撤回了一条消息',
      });
    }

    for (const post of result.posts) {
      const contact = contactById(post.authorId);
      if (!contact || !String(post.text || '').trim()) continue;
      const item = {
        id: makeId('feed'),
        authorId: contact.id,
        text: applyRegexRules(post.text),
        time: nowLabel(),
        images: [],
        likes: [],
        comments: [],
        status: 'sent',
      };
      state.feed.unshift(item);
      addPendingEvent({ type: 'post', actorId: contact.id, actorName: contact.name, text: item.text });
    }

    for (const comment of result.comments) {
      const contact = contactById(comment.authorId);
      const feed = state.feed.find((item) => item.id === comment.feedId);
      if (!contact || !feed || !String(comment.text || '').trim()) continue;
      feed.comments ||= [];
      const text = applyRegexRules(comment.text);
      feed.comments.push({ id: makeId('comment'), authorId: contact.id, text, status: 'sent' });
      addPendingEvent({
        type: 'comment',
        actorId: contact.id,
        actorName: contact.name,
        text,
        target: feed.text.slice(0, 60),
      });
    }

    for (const request of (result.friendRequests || []).slice(0, 3)) {
      const name = String(request.name || '').trim().slice(0, 80);
      const key = normalizeContactLookup(name);
      const exists =
        state.contacts.some((contact) => normalizeContactLookup(contact.name) === key) ||
        state.friendRequests.some((item) => normalizeContactLookup(item.name) === key) ||
        state.dismissedFriendRequestKeys.includes(key);
      if (!key || exists || !friendRequestEvidenceIsValid(request)) continue;
      state.friendRequests.push({
        id: makeId('friend-request'),
        name,
        initial: name.slice(0, 1),
        color: ['#78b7ac', '#b59bc7', '#94aeda', '#d39aa6'][state.friendRequests.length % 4],
        reason: String(request.reason || '申请添加你为好友').trim().slice(0, 180),
        signature: String(request.signature || '').trim().slice(0, 160),
        publicId: String(request.publicId || '').trim().slice(0, 60),
        evidenceQuote: String(request.evidenceQuote || '').trim().slice(0, 160),
        sourceCardId: state.linkedCard?.sourceId || '',
        createdAt: new Date().toISOString(),
      });
    }

    for (const groupData of result.groups || []) {
      const memberIds = (groupData.memberIds || []).filter((id) => contactById(id));
      if (!groupData.name || memberIds.length < 2 || !storyEvidenceIsValid(groupData.evidenceQuote)) continue;
      const groupNameKey = normalizeContactLookup(groupData.name);
      const memberKey = [...new Set(memberIds)].sort().join('|');
      const duplicate = state.groups.some(
        (group) =>
          normalizeContactLookup(group.name) === groupNameKey &&
          [...new Set(group.memberIds || [])].sort().join('|') === memberKey,
      );
      if (duplicate) continue;
      const id = makeId('group');
      state.groups.push({
        id,
        name: String(groupData.name),
        initial: String(groupData.name).slice(0, 1),
        color: '#596e9a',
        type: groupData.type === 'observer' ? 'observer' : 'system',
        memberIds,
        signature:
          groupData.type === 'observer' ? '旁观模式 · 群成员不知道你能看见' : '系统创建的群聊',
        avatar: '',
      });
      state.threads[id] = { messages: [] };
      addPendingEvent({
        type: 'group-created',
        actorName: '系统',
        target: groupData.name,
        text: groupData.type === 'observer' ? '发现了一个旁观群聊' : '将 user 拉入了群聊',
      });
    }

    for (const update of result.profileUpdates || []) {
      const contact = contactById(update.contactId);
      if (!contact) continue;
      const avatar = state.gallery.find((item) => item.id === update.avatarGalleryId && item.url);
      const background = state.gallery.find((item) => item.id === update.backgroundGalleryId && item.url);
      if (avatar) {
        contact.avatar = avatar.url;
        setContactArtStatus(contact, 'avatar', '');
      }
      if (background) {
        contact.background = background.url;
        setContactArtStatus(contact, 'background', '');
      }
      if (String(update.publicId || '').trim() && update.publicId !== contact.publicId) {
        contact.publicId = String(update.publicId).trim().slice(0, 60);
        addPendingEvent({
          type: 'profile-update',
          actorId: contact.id,
          actorName: contact.name,
          text: `将公开 ID 修改为 ${contact.publicId}`,
        });
      }
      if (String(update.signature || '').trim()) {
        contact.signature = String(update.signature).trim().slice(0, 160);
      }
    }

    if (result.summary && options.summaryTargetId) {
      const target = state.summaries.find((item) => item.id === options.summaryTargetId);
      if (target) {
        target.text = result.summary.trim();
        target.updatedAt = new Date().toISOString();
        target.source = 'ai';
      }
    }

    const imageJobs = options.purpose === 'contact-art'
      ? (result.imageJobs || []).slice(0, 1).map((job) => ({
          ...job,
          authorId: options.contactId,
          destination: options.artKind === 'background' ? 'background' : 'avatar',
        }))
      : result.imageJobs || [];
    let imageFailure = false;
    for (let index = 0; index < imageJobs.length; index += 1) {
      const imageItem = await processImageJob(imageJobs[index], {
        placeholderId: index === 0 ? options.imagePlaceholderId : '',
      });
      if (imageItem?.status === 'error') imageFailure = true;
    }

    state.runtime.lastRunAt = new Date().toISOString();
    if (!imageFailure) state.runtime.lastError = '';
    if (options.purpose === 'story') state.deferredForPhone = [];
    saveChatState();
  }

  function setContactArtStatus(contact, destination, status) {
    if (!contact || !['avatar', 'background'].includes(destination)) return;
    contact.artStatus ||= { avatar: '', background: '' };
    contact.artStatus[destination] = status;
  }

  function createImagePlaceholder(job, status = 'prompting') {
    const state = getChatState();
    if (!galleryCapacity(state)) return null;
    const destination = ['dynamic', 'avatar', 'background'].includes(job.destination)
      ? job.destination
      : 'gallery';
    const item = {
      id: makeId('image'),
      authorId: job.authorId || '',
      prompt: String(job.prompt || '').trim(),
      destination,
      url: '',
      time: nowLabel(),
      status,
      error: '',
      source: 'ai',
    };
    state.gallery.unshift(item);
    setContactArtStatus(contactById(item.authorId), destination, status);
    saveChatState();
    return item;
  }

  async function processImageJob(job, options = {}) {
    const state = getChatState();
    const settings = getGlobalSettings();
    const imageSettings = settings.imageApi;
    const prompt = String(job.prompt || '').trim();
    if (!prompt) return;
    let galleryItem = options.placeholderId
      ? state.gallery.find((item) => item.id === options.placeholderId)
      : null;
    if (!galleryItem && !galleryCapacity(state)) {
      state.runtime.lastError = `相册已达到 ${MAX_GALLERY_ITEMS} 个项目，请先整理后再生成图片。`;
      saveChatState();
      return;
    }
    const destination = ['dynamic', 'avatar', 'background'].includes(job.destination)
      ? job.destination
      : 'gallery';

    if (!galleryItem) {
      galleryItem = createImagePlaceholder(job, settings.imageGeneration.enabled ? 'generating' : 'waiting');
    } else {
      Object.assign(galleryItem, {
        authorId: job.authorId || galleryItem.authorId || '',
        prompt,
        destination,
        status: settings.imageGeneration.enabled ? 'generating' : 'waiting',
        error: '',
      });
      setContactArtStatus(contactById(galleryItem.authorId), destination, galleryItem.status);
    }
    if (!galleryItem) return;
    let dynamicMedia = null;
    if (destination === 'dynamic') {
      dynamicMedia = { url: '', prompt, status: galleryItem.status };
      state.feed.unshift({
        id: makeId('feed'),
        authorId: contactById(galleryItem.authorId)?.id || 'user',
        text: '分享了一张照片',
        time: nowLabel(),
        images: [dynamicMedia],
        likes: [],
        comments: [],
        status: 'sent',
      });
    }
    saveChatState();

    if (!settings.imageGeneration.enabled) return galleryItem;

    try {
      const generatedUrl = await generateImageWithProvider(imageSettings, prompt);

      if (!generatedUrl) throw new Error('生图接口没有返回图片地址或图片数据。');
      if (!isEmbeddedImage(generatedUrl) && !/^(?:https?:|blob:|\/)/i.test(String(generatedUrl))) {
        throw new Error(`生图接口没有返回可用图片：${String(generatedUrl).slice(0, 120)}`);
      }
      const url = await persistImageUrl(generatedUrl, `${destination}_${galleryItem.authorId || 'shared'}`);
      galleryItem.url = url;
      galleryItem.status = 'ready';
      galleryItem.error = '';
      if (dynamicMedia) Object.assign(dynamicMedia, { url, status: 'ready' });
      const contact = contactById(galleryItem.authorId);
      if (contact && destination === 'avatar') contact.avatar = url;
      if (contact && destination === 'background') contact.background = url;
      if (contact && ['avatar', 'background'].includes(destination)) {
        contact.needsIdentityArt = false;
        setContactArtStatus(contact, destination, '');
      }
      addPendingEvent({
        type: 'image',
        actorId: galleryItem.authorId,
        actorName: contactById(galleryItem.authorId)?.name || profileDisplayName(),
        text: '相册新增了一张照片',
      });
    } catch (error) {
      galleryItem.status = 'error';
      galleryItem.error = error.message;
      if (dynamicMedia) Object.assign(dynamicMedia, { status: 'error', error: error.message });
      setContactArtStatus(contactById(galleryItem.authorId), destination, 'error');
      state.runtime.lastError = error.message;
      console.error(`[${MODULE_ID}] 生图失败。`, error);
    }
    saveChatState();
    return galleryItem;
  }

  function parseImageSize(value, fallback = [1024, 1024]) {
    const match = String(value || '').match(/^(\d{2,5})x(\d{2,5})$/i);
    return match ? [Number(match[1]), Number(match[2])] : fallback;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('图片读取失败'));
      reader.readAsDataURL(blob);
    });
  }

  async function extractFirstImageFromZip(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    let eocd = -1;
    for (let offset = view.byteLength - 22; offset >= Math.max(0, view.byteLength - 65557); offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) {
        eocd = offset;
        break;
      }
    }
    if (eocd < 0) throw new Error('NAI 返回的压缩包无法识别。');
    const centralOffset = view.getUint32(eocd + 16, true);
    if (view.getUint32(centralOffset, true) !== 0x02014b50) throw new Error('NAI 压缩包目录无效。');
    const method = view.getUint16(centralOffset + 10, true);
    const compressedSize = view.getUint32(centralOffset + 20, true);
    const fileNameLength = view.getUint16(centralOffset + 28, true);
    const extraLength = view.getUint16(centralOffset + 30, true);
    const localOffset = view.getUint32(centralOffset + 42, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const nameBytes = new Uint8Array(arrayBuffer, centralOffset + 46, fileNameLength);
    const fileName = new TextDecoder().decode(nameBytes);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = new Uint8Array(arrayBuffer, dataOffset, compressedSize);
    let bytes = compressed;
    if (method === 8) {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (method !== 0) {
      throw new Error(`暂不支持 NAI 压缩方式 ${method}`);
    }
    const mime = fileName.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png';
    return blobToDataUrl(new Blob([bytes], { type: mime }));
  }

  async function generateImageWithProvider(imageSettings, prompt) {
    const transport = imageSettings.transport === 'custom' ? 'openai' : imageSettings.transport;
    const timeoutMs = Math.min(180, Math.max(10, Number(imageSettings.timeoutSeconds) || 20)) * 1000;
    if (transport === 'builtin') {
      const execute = getContext()?.executeSlashCommandsWithOptions;
      if (!execute) throw new Error('没有检测到酒馆内置生图命令。');
      const safePrompt = prompt.replaceAll('|', ' ').replaceAll('\n', ' ');
      const result = await execute(`/sd quiet=true ${safePrompt}`);
      return String(result?.pipe ?? result?.output ?? result ?? '').trim();
    }

    if (transport === 'comfyui') {
      if (!imageSettings.url || !imageSettings.comfyWorkflow) {
        throw new Error('请填写 ComfyUI 地址并粘贴 API 工作流 JSON。');
      }
      const escapedPrompt = prompt
        .replaceAll('\\', '\\\\')
        .replaceAll('"', '\\"')
        .replaceAll('\r', '')
        .replaceAll('\n', '\\n');
      const escapedModel = String(imageSettings.model || '')
        .replaceAll('\\', '\\\\')
        .replaceAll('"', '\\"');
      const workflow = JSON.parse(
        imageSettings.comfyWorkflow
          .replaceAll('{{prompt}}', escapedPrompt)
          .replaceAll('{{model}}', escapedModel),
      );
      const base = String(imageSettings.url).replace(/\/+$/, '');
      const deadline = Date.now() + timeoutMs;
      const remaining = () => Math.max(1, deadline - Date.now());
      const queued = await fetchWithTimeout(
        `${base}/prompt`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: workflow, client_id: makeId('tp') }),
        },
        remaining(),
        'ComfyUI',
      );
      if (!queued.ok) throw new Error(`ComfyUI 提交失败：${queued.status}`);
      const promptId = (await queued.json()).prompt_id;
      if (!promptId) throw new Error('ComfyUI 没有返回 prompt_id。');
      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, Math.min(750, remaining())));
        if (Date.now() >= deadline) break;
        const historyResponse = await fetchWithTimeout(
          `${base}/history/${encodeURIComponent(promptId)}`,
          {},
          Math.min(5000, remaining()),
          'ComfyUI',
        );
        if (!historyResponse.ok) continue;
        const history = await historyResponse.json();
        const outputs = history?.[promptId]?.outputs || {};
        const image = Object.values(outputs).flatMap((output) => output.images || [])[0];
        if (!image) continue;
        const params = new URLSearchParams({
          filename: image.filename,
          subfolder: image.subfolder || '',
          type: image.type || 'output',
        });
        const imageResponse = await fetchWithTimeout(
          `${base}/view?${params}`,
          {},
          remaining(),
          'ComfyUI',
        );
        if (!imageResponse.ok) throw new Error(`ComfyUI 图片读取失败：${imageResponse.status}`);
        const blob = await imageResponse.blob();
        return blobToDataUrl(blob);
      }
      throw new Error(timeoutMessage('ComfyUI', timeoutMs));
    }

    const key = getSessionSecret(imageSecretKind(imageSettings.transport));
    if (!imageSettings.url || !imageSettings.model || !key) {
      throw new Error('当前生图接口的地址、模型和本次会话密钥都必须填写。');
    }
    if (transport === 'banana') {
      const base = String(imageSettings.url).replace(/\/+$/, '');
      const response = await fetchWithTimeout(
        `${base}/models/${encodeURIComponent(imageSettings.model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
        },
        timeoutMs,
        'Gemini Image',
      );
      if (!response.ok) throw new Error(`Gemini Image 返回 ${response.status}`);
      const data = await response.json();
      const inline = data?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
      return inline?.data ? `data:${inline.mimeType || 'image/png'};base64,${inline.data}` : '';
    }

    if (transport === 'nai') {
      const [width, height] = parseImageSize(imageSettings.size, [832, 1216]);
      const response = await fetchWithTimeout(
        apiEndpoint(imageSettings.url, '/ai/generate-image'),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            input: prompt,
            model: imageSettings.model,
            action: 'generate',
            parameters: {
              width,
              height,
              steps: Number(imageSettings.naiSteps) || 28,
              scale: 5,
              sampler: imageSettings.naiSampler || 'k_euler',
              n_samples: 1,
              negative_prompt: imageSettings.negativePrompt || '',
              qualityToggle: true,
            },
          }),
        },
        timeoutMs,
        'NovelAI',
      );
      if (!response.ok) throw new Error(`NovelAI 返回 ${response.status}`);
      const contentType = response.headers.get('content-type') || '';
      if (contentType.startsWith('image/')) return blobToDataUrl(await response.blob());
      return extractFirstImageFromZip(await response.arrayBuffer());
    }

    const response = await fetchWithTimeout(
      apiEndpoint(imageSettings.url, '/images/generations'),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: imageSettings.model,
          prompt,
          size: imageSettings.size || '1024x1024',
          n: 1,
          response_format: 'b64_json',
        }),
      },
      timeoutMs,
      'OpenAI 兼容生图接口',
    );
    if (!response.ok) throw new Error(`GPT Image 返回 ${response.status}`);
    const data = await response.json();
    return (
      data?.data?.[0]?.url ||
      (data?.data?.[0]?.b64_json ? `data:image/png;base64,${data.data[0].b64_json}` : '')
    );
  }

  async function runCoordinator(root, purpose, extra = {}) {
    const storyKey = purpose === 'story' ? extra.storyKey || storyEventKey(extra.triggerMessageId) : '';
    if (coordinatorBusy) {
      if (
        purpose === 'story' &&
        storyKey !== activeStoryKey &&
        !queuedStoryPayloads.some((item) => item.storyKey === storyKey)
      ) {
        queuedStoryPayloads.push({ ...extra, storyKey });
      }
      if (purpose !== 'story') showToast(root, '手机主 AI 正在处理上一项任务', 'info');
      return null;
    }

    coordinatorBusy = true;
    if (purpose === 'story') activeStoryKey = storyKey;
    let completed = false;
    render(root);
    try {
      let result;
      if (!getContext() && !getGlobalSettings().phoneApi.enabled) {
        result = simulateCoordinator(purpose, extra);
      } else {
        result = parseCoordinatorResponse(await requestPhoneAi(purpose, extra));
      }
      await applyCoordinatorResult(result, { ...extra, purpose });
      if (purpose === 'story' && storyKey) {
        const state = getChatState();
        if (!state.processedStoryIds.includes(storyKey)) state.processedStoryIds.push(storyKey);
        state.processedStoryIds = state.processedStoryIds.slice(-100);
        saveChatState();
      }
      completed = true;
      return result;
    } catch (error) {
      getChatState().runtime.lastError = error.message;
      saveChatState();
      showToast(root, error.message, 'error');
      console.error(`[${MODULE_ID}] 手机主 AI 处理失败。`, error);
      return null;
    } finally {
      coordinatorBusy = false;
      activeStoryKey = '';
      render(root);
      if (!completed && purpose === 'story' && Number(extra.retryCount || 0) < 2) {
        const retry = { ...extra, storyKey, retryCount: Number(extra.retryCount || 0) + 1 };
        if (!queuedStoryPayloads.some((item) => item.storyKey === storyKey)) queuedStoryPayloads.unshift(retry);
      }
      if (queuedStoryPayloads.length) {
        const next = queuedStoryPayloads.shift();
        window.setTimeout(() => runCoordinator(root, 'story', next), completed ? 80 : 1200);
      }
    }
  }

  function batchToUserEvents(batch) {
    const state = getChatState();
    const profile = getGlobalSettings().profile;
    return batch.map((item) => {
      if (item.type === 'message') {
        const contact = contactById(item.contactId);
        return {
          id: makeId('event'),
          createdAt: new Date().toISOString(),
          type: 'message',
          channel: 'private',
          direction: 'outgoing',
          actorId: 'user',
          actorName: profileDisplayName(profile),
          target: contact?.name || '联系人',
          text: item.text,
        };
      }
      if (item.type === 'group-message') {
        return {
          id: makeId('event'),
          createdAt: new Date().toISOString(),
          type: 'group-message',
          channel: 'group',
          direction: 'outgoing',
          actorId: 'user',
          actorName: profileDisplayName(profile),
          target: groupById(item.groupId)?.name || '群聊',
          text: item.text,
        };
      }
      if (item.type === 'recall') {
        return {
          id: makeId('event'),
          createdAt: new Date().toISOString(),
          type: 'recall',
          channel: item.groupId ? 'group' : 'private',
          direction: 'outgoing',
          actorId: 'user',
          actorName: profileDisplayName(profile),
          target: groupById(item.groupId)?.name || contactById(item.contactId)?.name || '会话',
          text: '撤回了一条消息',
        };
      }
      if (item.type === 'like') {
        const feed = state.feed.find((entry) => entry.id === item.feedId);
        return {
          id: makeId('event'),
          createdAt: new Date().toISOString(),
          type: 'like',
          channel: 'dynamic',
          direction: 'outgoing',
          actorId: 'user',
          actorName: profileDisplayName(profile),
          target: feed?.text?.slice(0, 60) || '一条动态',
          text: item.liked ? '点赞' : '取消点赞',
        };
      }
      if (item.type === 'comment') {
        const feed = state.feed.find((entry) => entry.id === item.feedId);
        return {
          id: makeId('event'),
          createdAt: new Date().toISOString(),
          type: 'comment',
          channel: 'dynamic',
          direction: 'outgoing',
          actorId: 'user',
          actorName: profileDisplayName(profile),
          target: feed?.text?.slice(0, 60) || '一条动态',
          text: item.text,
        };
      }
      return {
        id: makeId('event'),
        createdAt: new Date().toISOString(),
        type: 'post',
        channel: 'dynamic',
        direction: 'outgoing',
        actorId: 'user',
        actorName: profileDisplayName(profile),
        text: item.text,
      };
    });
  }

  async function sendBatch(root) {
    const batch = collectDraftBatch();
    if (!batch.length) {
      showToast(root, '还没有等待处理的消息、动态、评论或点赞', 'error');
      return;
    }
    const state = getChatState();
    const pendingStart = state.pendingEvents.length;
    const result = await runCoordinator(root, 'batch', { batch });
    if (!result) return;
    const generatedEvents = state.pendingEvents.splice(pendingStart);
    const userEvents = batchToUserEvents(batch);
    state.pendingEvents.push(...userEvents, ...generatedEvents);
    markBatchSent(batch);
    saveChatState();
    render(root);
    showToast(root, '已发送给手机 AI，并完成本轮角色选择');
  }

  function deferBatchToStory(root) {
    const batch = collectDraftBatch();
    if (!batch.length) {
      showToast(root, '还没有等待处理的内容', 'error');
      return;
    }
    const state = getChatState();
    const userEvents = batchToUserEvents(batch);
    state.pendingEvents.push(...userEvents);
    state.deferredForPhone.push(...clone(userEvents));
    markBatchSent(batch);
    for (const thread of Object.values(state.threads)) {
      for (const message of thread.messages) {
        if (batch.some((item) => item.id === message.id) && message.author === 'user') {
          message.status = message.status === 'recalled' ? 'recalled' : 'deferred';
        }
      }
    }
    saveChatState();
    render(root);
    showToast(root, '已只保存到记录；下一轮正文会先读到这些内容');
  }

  function addSummary(root) {
    const state = getChatState();
    state.summaries.push({
      id: makeId('summary'),
      title: ordinalSummaryName(state.summaries.length),
      text: '',
      updatedAt: '',
      source: 'manual',
    });
    saveChatState();
    render(root);
  }

  function saveSummaries(root) {
    const state = getChatState();
    for (const summary of state.summaries) {
      summary.updatedAt = new Date().toISOString();
      summary.source = 'manual';
    }
    saveChatState();
    render(root);
    showToast(root, '所有小总结修改都已保存');
  }

  async function generateSummaryRange(root) {
    const startFloor = Math.max(
      0,
      Number(root.querySelector('[data-tp-summary-range="start"]')?.value) || 0,
    );
    const endFloor = Math.max(
      startFloor,
      Number(root.querySelector('[data-tp-summary-range="end"]')?.value) || startFloor,
    );
    const summaryTargetId = root.querySelector('[data-tp-summary-target]')?.value;
    const context = getContext();
    const storyRange = Array.isArray(context?.chat)
      ? context.chat.slice(startFloor, endFloor + 1).map((message, index) => ({
          floor: startFloor + index,
          role: message.is_user ? 'user' : 'assistant',
          name: message.name || (message.is_user ? context.name1 : context.name2),
          content: String(message.mes || '').slice(0, 16000),
        }))
      : [];
    const result = await runCoordinator(root, 'summary-range', {
      startFloor,
      endFloor,
      storyRange,
      summaryTargetId,
    });
    if (result?.summary) showToast(root, '指定楼层的小总结已经回填');
  }

  function pendingEventsText(events) {
    return events
      .map((event) => {
        if (event.direction === 'outgoing' && event.type === 'message') {
          return `${event.actorName} 给 ${event.target} 回复：${event.text}`;
        }
        if (event.direction === 'outgoing' && event.type === 'post') {
          return `${event.actorName} 发布动态：${event.text}`;
        }
        if (event.direction === 'outgoing' && event.type === 'comment') {
          return `${event.actorName} 评论动态“${event.target}”：${event.text}`;
        }
        if (event.direction === 'outgoing' && event.type === 'group-message') {
          return `${event.actorName} 在群聊“${event.target}”中发送：${event.text}`;
        }
        if (event.direction === 'outgoing' && event.type === 'recall') {
          return `${event.actorName} 在“${event.target}”中撤回了一条消息`;
        }
        if (event.direction === 'outgoing' && event.type === 'like') {
          return `${event.actorName}${event.text}了动态“${event.target}”`;
        }
        if (event.type === 'message') return `${event.actorName} 发来消息：${event.text}`;
        if (event.type === 'group-message') return `${event.actorName} 在群聊“${event.target}”中说：${event.text}`;
        if (event.type === 'recall') return `${event.actorName} 在“${event.target}”中撤回了一条消息`;
        if (event.type === 'group-created') return `${event.actorName}${event.text}“${event.target}”`;
        if (event.type === 'post') return `${event.actorName} 发布动态：${event.text}`;
        if (event.type === 'comment') return `${event.actorName} 评论动态：${event.text}`;
        if (event.type === 'image') return `${event.actorName}：${event.text}`;
        if (event.type === 'profile-update') return `${event.actorName}${event.text}`;
        if (event.type === 'friend-added') return event.text;
        if (event.type === 'friend-request-rejected') return event.text;
        return `${event.actorName || '手机'}：${event.text || ''}`;
      })
      .join('\n');
  }

  const PHONE_EVENT_SECTIONS = [
    { key: 'private', label: '私信' },
    { key: 'group', label: '群聊' },
    { key: 'dynamic', label: '动态' },
    { key: 'other', label: '其他互动' },
  ];

  function phoneEventSectionKey(event) {
    if (['private', 'group', 'dynamic'].includes(event?.channel)) return event.channel;
    if (['group-message', 'group-created'].includes(event?.type)) return 'group';
    if (event?.type === 'recall') {
      return getChatState().groups.some((group) => group.name === event.target) ? 'group' : 'private';
    }
    if (['post', 'comment', 'like', 'image'].includes(event?.type)) return 'dynamic';
    if (event?.type === 'message') return 'private';
    return 'other';
  }

  function groupedPhoneEvents(events) {
    return PHONE_EVENT_SECTIONS.map((section) => ({
      ...section,
      events: (events || []).filter((event) => phoneEventSectionKey(event) === section.key),
    })).filter((section) => section.events.length);
  }

  function groupedPendingEventsText(events) {
    return groupedPhoneEvents(events)
      .map((section) => `【${section.label}】\n${pendingEventsText(section.events)}`)
      .join('\n\n');
  }

  function phoneAttachmentPrompt(attachment) {
    const profile = attachment?.profile || { name: '{{user}}', id: '', signature: '' };
    const events = attachment?.events || [];
    const profileLines = [`名字：${profile.name || '{{user}}'}`];
    if (profile.id) profileLines.push(`ID：${profile.id}`);
    if (profile.signature) profileLines.push(`个性签名：${profile.signature}`);
    return `<phone_profile>\n这是 user 在小手机通讯中公开设置的个人资料，角色可以正常读取：\n${profileLines.join(
      '\n',
    )}\n</phone_profile>${
      events.length
        ? `\n<phone_context>\n以下是 user 本轮发送正文前发生的小手机内容。请将其视为已经发生的线上事件，并保持角色认知边界：\n${groupedPendingEventsText(
            events,
          )}\n</phone_context>`
        : ''
    }`;
  }

  function setPhonePromptFromAttachment(attachment) {
    if (!attachment) return false;
    getContext()?.setExtensionPrompt?.(PROMPT_KEY, phoneAttachmentPrompt(attachment), 1, 0, false, 0);
    return true;
  }

  function findAttachedPhonePacket(messageId) {
    const chat = getContext()?.chat || [];
    let start = Number.isFinite(Number(messageId)) ? Number(messageId) : chat.length - 1;
    start = Math.min(chat.length - 1, Math.max(0, start));
    for (let index = start; index >= 0; index -= 1) {
      const message = chat[index];
      if (message?.is_user && message.extra?.tavern_pocket) {
        return { messageId: index, attachment: message.extra.tavern_pocket };
      }
    }
    return null;
  }

  function restoreAttachedPhonePrompt(messageId) {
    const packet = findAttachedPhonePacket(messageId);
    return packet ? setPhonePromptFromAttachment(packet.attachment) : false;
  }

  async function attachPendingEventsToUserMessage(messageId) {
    const context = getContext();
    const state = getChatState();
    if (!context || !context.chat?.[messageId]) return;

    const events = clone(state.pendingEvents);
    const profile = clone(getGlobalSettings().profile);
    const message = context.chat[messageId];
    message.extra ||= {};
    message.extra.tavern_pocket = {
      version: 5,
      attachedAt: new Date().toISOString(),
      profile,
      events,
    };

    setPhonePromptFromAttachment(message.extra.tavern_pocket);

    if (events.length) {
      state.pendingEvents = [];
      saveChatState();
    }
    await context.saveChat?.();
  }

  async function testPhoneApi(root, phase = 'testing') {
    captureSecretInput(root, 'phone');
    if (!getContext() && !getGlobalSettings().phoneApi.enabled) {
      showToast(root, '本地预览未连接真实接口；标签和批量流程可以继续体验', 'info');
      return;
    }
    if (coordinatorBusy) {
      showToast(root, '手机主 AI 正在处理上一项任务', 'info');
      return;
    }

    coordinatorBusy = true;
    setApiStatus(root, 'phone', phase, phase === 'connecting' ? '连接中…' : '正在测试…');
    try {
      const rawText = await requestPhoneAi('test', { connectionTest: true });
      parseCoordinatorResponse(rawText);
      getGlobalSettings().phoneApi.connected = true;
      saveGlobalSettings();
      setApiStatus(root, 'phone', 'connected', '已连接，响应格式正常');
      showToast(root, '手机 API 连接和返回格式都正常');
    } catch (error) {
      getGlobalSettings().phoneApi.connected = false;
      saveGlobalSettings();
      getChatState().runtime.lastError = error.message;
      saveChatState();
      setApiStatus(root, 'phone', 'error', `连接失败：${error.message}`);
      showToast(root, `手机 API 测试失败：${error.message}`, 'error');
    } finally {
      coordinatorBusy = false;
      render(root);
    }
  }

  async function fetchPhoneModels(root) {
    captureSecretInput(root, 'phone');
    const settings = getGlobalSettings().phoneApi;
    const key = getSessionSecret('phone');
    if (settings.transport !== 'custom' || !settings.url || !key) {
      showToast(root, '请先填写自定义 API 地址和本次会话密钥', 'error');
      return;
    }
    setApiStatus(root, 'phone', 'loading', '正在获取模型…');
    try {
      const timeoutMs = Math.min(180, Math.max(10, Number(settings.timeoutSeconds) || 45)) * 1000;
      const data = await fetchOpenAiModels(settings.url, key, timeoutMs, '模型列表接口');
      settings.models = (Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [])
        .map((item) => (typeof item === 'string' ? item : item?.id))
        .filter(Boolean)
        .sort();
      if (!settings.model && settings.models.length) settings.model = settings.models[0];
      settings.connected = true;
      saveGlobalSettings();
      setApiStatus(
        root,
        'phone',
        'connected',
        settings.models.length ? `已获取 ${settings.models.length} 个模型` : '接口已连接，但未返回模型',
      );
      showToast(root, settings.models.length ? `已获取 ${settings.models.length} 个模型` : '接口没有返回模型列表');
    } catch (error) {
      settings.connected = false;
      saveGlobalSettings();
      setApiStatus(root, 'phone', 'error', error.message);
      showToast(root, error.message, 'error');
    }
  }

  async function connectPhoneApi(root) {
    captureSecretInput(root, 'phone');
    const phone = getGlobalSettings().phoneApi;
    phone.enabled = true;
    saveGlobalSettings();
    await testPhoneApi(root, 'connecting');
  }

  function modelIdsFromResponse(data) {
    const source = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.models)
        ? data.models
        : Array.isArray(data)
          ? data
          : [];
    return [...new Set(
      source
        .map((item) => (typeof item === 'string' ? item : item?.id || item?.name || item?.model))
        .filter(Boolean)
        .map(String),
    )].sort();
  }

  function comfyModelIds(objectInfo) {
    const models = [];
    for (const nodeName of ['CheckpointLoaderSimple', 'CheckpointLoader', 'UNETLoader', 'UnetLoaderGGUF']) {
      const required = objectInfo?.[nodeName]?.input?.required || {};
      for (const field of ['ckpt_name', 'unet_name', 'model_name']) {
        const values = required?.[field]?.[0];
        if (Array.isArray(values)) models.push(...values);
      }
    }
    return [...new Set(models.filter(Boolean).map(String))].sort();
  }

  async function discoverImageModels(root, settings) {
    const timeoutMs = Math.min(180, Math.max(10, Number(settings.timeoutSeconds) || 20)) * 1000;
    const secretKind = imageSecretKind(settings.transport);
    captureSecretInput(root, secretKind);
    const key = getSessionSecret(secretKind);

    if (settings.transport === 'builtin') {
      if (!getContext()?.executeSlashCommandsWithOptions) {
        throw new Error('没有检测到 SillyTavern 的命令接口。请确认酒馆版本和 Image Generation 扩展。');
      }
      return { models: [], message: '酒馆内置生图的模型由 Image Generation 扩展管理。' };
    }
    if (settings.transport === 'nai') {
      return {
        models: [
          'nai-diffusion-4-5-full',
          'nai-diffusion-4-5-curated',
          'nai-diffusion-4-full',
          'nai-diffusion-4-curated-preview',
          'nai-diffusion-3',
        ],
        message: '已载入 NovelAI 支持的模型列表',
      };
    }
    if (!settings.url) throw new Error('请先填写生图接口地址。');

    if (settings.transport === 'comfyui') {
      const response = await fetchWithTimeout(
        apiEndpoint(settings.url, '/object_info'),
        {},
        timeoutMs,
        'ComfyUI 模型接口',
      );
      if (!response.ok) throw new Error(`ComfyUI 模型接口返回 ${response.status}`);
      const models = comfyModelIds(await response.json());
      return {
        models,
        message: models.length ? `已从 ComfyUI 读取 ${models.length} 个模型` : 'ComfyUI 已响应，但没有发现模型加载节点',
      };
    }
    if (!key) throw new Error('请先填写本次会话生图密钥。');

    if (settings.transport === 'banana') {
      const endpoint = new URL(apiEndpoint(settings.url, '/models'));
      endpoint.searchParams.set('key', key);
      const response = await fetchWithTimeout(endpoint.toString(), {}, timeoutMs, 'Gemini 模型接口');
      if (!response.ok) throw new Error(`Gemini 模型接口返回 ${response.status}`);
      const data = await response.json();
      const candidates = (Array.isArray(data?.models) ? data.models : []).filter((model) =>
        !Array.isArray(model?.supportedGenerationMethods) ||
        model.supportedGenerationMethods.includes('generateContent'),
      );
      const all = modelIdsFromResponse(candidates).map((model) => model.replace(/^models\//, ''));
      const imageModels = all.filter((model) => /(image|imagen|banana)/i.test(model));
      const models = imageModels.length ? imageModels : all;
      return { models, message: models.length ? `已从 Gemini 读取 ${models.length} 个模型` : 'Gemini 未返回模型' };
    }

    const data = await fetchOpenAiModels(settings.url, key, timeoutMs, '生图模型列表接口');
    const all = modelIdsFromResponse(data);
    const imageModels = all.filter((model) => /(gpt-image|dall-e|image|imagen|flux|stable|recraft|ideogram|kolors)/i.test(model));
    const models = settings.transport === 'openai' && imageModels.length ? imageModels : all;
    return { models, message: models.length ? `已获取 ${models.length} 个生成模型` : '接口已响应，但没有返回模型' };
  }

  async function fetchImageModels(root) {
    const settings = getGlobalSettings().imageApi;
    setApiStatus(root, 'image', 'loading', '正在获取生成模型…');
    try {
      const discovery = await discoverImageModels(root, settings);
      settings.models = discovery.models;
      if (!settings.model && settings.models.length) settings.model = settings.models[0];
      syncActiveImageProvider(settings);
      saveGlobalSettings();
      setApiStatus(root, 'image', 'idle', discovery.message);
      showToast(root, discovery.message, settings.models.length ? 'success' : 'info');
    } catch (error) {
      settings.connected = false;
      saveGlobalSettings();
      setApiStatus(root, 'image', 'error', error.message);
      showToast(root, error.message, 'error');
    }
  }

  async function connectImageApi(root) {
    const settings = getGlobalSettings().imageApi;
    setApiStatus(root, 'image', 'connecting', '正在检查生图接口…');
    try {
      if (settings.transport === 'nai') {
        captureSecretInput(root, imageSecretKind('nai'));
        if (!settings.model || !getSessionSecret(imageSecretKind('nai'))) {
          throw new Error('请先填写 NAI 模型和本次会话密钥。');
        }
        settings.models = (await discoverImageModels(root, settings)).models;
        settings.connected = true;
        syncActiveImageProvider(settings);
        saveGlobalSettings();
        const message = 'NAI 配置已就绪；密钥和额度会在首次生图时验证';
        setApiStatus(root, 'image', 'connected', message);
        showToast(root, message, 'info');
        return;
      }
      if (settings.transport === 'comfyui' && !settings.comfyWorkflow) {
        throw new Error('请先粘贴 ComfyUI API 工作流 JSON。');
      }
      if (settings.transport === 'comfyui') JSON.parse(settings.comfyWorkflow);

      const discovery = await discoverImageModels(root, settings);
      if (discovery.models.length) {
        settings.models = discovery.models;
        if (!settings.model) settings.model = settings.models[0];
      }
      if (['banana', 'openai', 'custom'].includes(settings.transport) && !settings.model) {
        throw new Error('接口已响应，但没有可用模型；请手动填写生成模型。');
      }
      settings.connected = true;
      syncActiveImageProvider(settings);
      saveGlobalSettings();
      const message = settings.transport === 'builtin' ? '已检测到酒馆内置生图命令' : '生图接口连接成功';
      setApiStatus(root, 'image', 'connected', message);
      showToast(root, message);
    } catch (error) {
      settings.connected = false;
      saveGlobalSettings();
      setApiStatus(root, 'image', 'error', error.message);
      showToast(root, `生图接口连接失败：${error.message}`, 'error');
    }
  }

  function readImageFile(file, maxEdge = 1280) {
    return new Promise((resolve, reject) => {
      if (!file?.type?.startsWith('image/')) {
        reject(new Error('请选择图片文件'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error('图片读取失败'));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('图片格式无法识别'));
        image.onload = () => {
          let targetEdge = maxEdge;
          let quality = 0.82;
          let dataUrl = '';
          for (let attempt = 0; attempt < 6; attempt += 1) {
            const scale = Math.min(1, targetEdge / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            if (dataUrl.length <= MAX_MEDIA_DATA_URL_LENGTH || targetEdge <= 480) break;
            targetEdge = Math.max(480, Math.round(targetEdge * 0.78));
            quality = Math.max(0.58, quality - 0.06);
          }
          if (dataUrl.length > MAX_MEDIA_DATA_URL_LENGTH * 1.5) {
            reject(new Error('图片压缩后仍然过大，请先缩小图片再上传'));
            return;
          }
          resolve(dataUrl);
        };
        image.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function validateImageWorldBook(value) {
    if (!value || value.format !== 'tavern-pocket-image-worldbook' || !Array.isArray(value.entries)) {
      throw new Error('这不是酒馆小手机支持的生图世界书 JSON');
    }
    return {
      format: 'tavern-pocket-image-worldbook',
      version: Number(value.version) || 1,
      name: String(value.name || '导入的生图世界书'),
      entries: value.entries
        .filter((entry) => entry && entry.content)
        .map((entry, index) => ({
          id: String(entry.id || makeId(`image-rule-${index}`)),
          name: String(entry.name || `规则 ${index + 1}`),
          enabled: entry.enabled !== false,
          content: String(entry.content),
        })),
    };
  }

  function saveImageWorldBook(root) {
    try {
      const raw = root.querySelector('[data-tp-image-worldbook-text]')?.value || '';
      getGlobalSettings().imageWorldBook = imageWorldBookFromText(raw);
      saveGlobalSettings();
      showToast(root, '生图世界书已保存');
    } catch (error) {
      showToast(root, `保存失败：${error.message}`, 'error');
    }
  }

  function downloadJson(data, fileName) {
    const text = JSON.stringify(data, null, 2);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportImageWorldBook(root) {
    downloadJson(getGlobalSettings().imageWorldBook, '酒馆小手机-生图世界书.json');
    showToast(root, '生图世界书已导出');
  }

  function validatePresetFile(value) {
    const list = Array.isArray(value) ? value : value?.presets;
    if (!Array.isArray(list)) throw new Error('这不是可识别的酒馆小手机预设文件');
    return list
      .filter((item) => item && item.content)
      .map((item, index) => ({
        id: String(item.id || makeId(`preset-${index}`)),
        name: String(item.name || `规则 ${index + 1}`),
        enabled: item.enabled !== false,
        content: String(item.content),
      }));
  }

  function exportPresets(root) {
    const settings = getGlobalSettings();
    const activeSet = activePresetSet(settings);
    downloadJson(
      {
        format: 'tavern-pocket-presets',
        version: 2,
        name: activeSet?.name || '默认预设',
        presets: activePresetRules(settings),
      },
      `酒馆小手机-${activeSet?.name || '角色行动预设'}.json`,
    );
    showToast(root, `已导出“${activeSet?.name || '默认预设'}”`);
  }

  async function handleFileInput(target, root) {
    const files = [...(target.files || [])];
    if (!files.length) return;
    try {
      if (target.dataset.tpModalUpload) {
        const dataUrl = await readImageFile(
          files[0],
          ['avatar', 'sticker'].includes(target.dataset.tpModalUpload) ? 640 : 1600,
        );
        const savedUrl = await persistImageUrl(dataUrl, `modal_${target.dataset.tpModalUpload}`);
        ui.modal.uploads[target.dataset.tpModalUpload] = savedUrl;
        const preview = root.querySelector(
          `[data-tp-upload-preview="${target.dataset.tpModalUpload}"]`,
        );
        if (preview) preview.innerHTML = `<img src="${escapeAttribute(savedUrl)}" alt="上传预览" />`;
        showToast(root, '图片已读取，点击保存后生效');
        return;
      }
      if (target.hasAttribute('data-tp-wallpaper-upload')) {
        getGlobalSettings().wallpaper = await persistImageUrl(
          await readImageFile(files[0], 1800),
          'wallpaper',
        );
        saveGlobalSettings();
        render(root);
        showToast(root, '自定义壁纸已应用');
        return;
      }
      if (target.dataset.tpContactUpload) {
        const contact = contactById(target.dataset.tpContactId);
        if (!contact) return;
        const dataUrl = await readImageFile(files[0], target.dataset.tpContactUpload === 'avatar' ? 640 : 1600);
        contact[target.dataset.tpContactUpload] = await persistImageUrl(
          dataUrl,
          `${contact.id}_${target.dataset.tpContactUpload}`,
        );
        setContactArtStatus(contact, target.dataset.tpContactUpload, '');
        contact.needsIdentityArt = false;
        saveChatState();
        render(root);
        showToast(root, target.dataset.tpContactUpload === 'avatar' ? '角色头像已更新' : '角色背景墙已更新');
        return;
      }
      if (target.hasAttribute('data-tp-gallery-upload')) {
        const authorId = target.dataset.tpContactId || 'user';
        const uploadCount = Math.min(files.length, MAX_GALLERY_UPLOAD_BATCH, galleryCapacity());
        if (!uploadCount) {
          showToast(root, `相册已达到 ${MAX_GALLERY_ITEMS} 个项目，请先整理后再上传`, 'error');
          return;
        }
        for (const file of files.slice(0, uploadCount)) {
          const dataUrl = await readImageFile(file, 1600);
          const savedUrl = await persistImageUrl(dataUrl, `gallery_${authorId}`);
          getChatState().gallery.unshift({
            id: makeId('image'),
            authorId,
            prompt: file.name,
            destination: 'gallery',
            url: savedUrl,
            time: nowLabel(),
            status: 'ready',
            source: 'upload',
          });
        }
        saveChatState();
        render(root);
        showToast(root, `已上传 ${uploadCount} 张图片`);
        return;
      }
      if (target.hasAttribute('data-tp-import-image-book')) {
        const text = await files[0].text();
        getGlobalSettings().imageWorldBook = validateImageWorldBook(JSON.parse(text));
        saveGlobalSettings();
        render(root);
        showToast(root, '生图世界书导入成功');
        return;
      }
      if (target.hasAttribute('data-tp-import-presets')) {
        const text = await files[0].text();
        const value = JSON.parse(text);
        const settings = getGlobalSettings();
        const id = makeId('preset-set');
        const fallbackName = files[0].name.replace(/\.json$/i, '') || '导入的预设';
        settings.presetLibrary.push({
          id,
          name: String(value?.name || fallbackName).slice(0, 80),
          rules: validatePresetFile(value),
        });
        settings.activePresetId = id;
        settings.presets = activePresetRules(settings);
        saveGlobalSettings();
        render(root);
        showToast(root, `预设“${String(value?.name || fallbackName).slice(0, 80)}”已保存并启用`);
      }
    } catch (error) {
      showToast(root, error.message, 'error');
    } finally {
      target.value = '';
    }
  }

  function contactArtFallbackPrompt(contact, artKind) {
    const card = contact.characterCard || {};
    const identity = [
      card.focusDescription,
      card.description,
      card.personality,
      card.scenario,
    ]
      .filter(Boolean)
      .join('；')
      .slice(0, 4000);
    return artKind === 'background'
      ? `${contact.name}的个人主页背景墙，画面只表现符合角色审美与生活环境的场景，不出现文字和水印。${identity}`
      : `${contact.name}的社交头像，清晰面部或半身构图，外貌、服装和气质严格符合角色卡，不出现文字和水印。${identity}`;
  }

  async function generateContactArt(root, contactId, artKind) {
    const contact = contactById(contactId);
    if (!contact) return;
    const settings = getGlobalSettings();
    if (!settings.imageGeneration.enabled) {
      showToast(root, '请先在“关于 → AI 生图”中开启生图总开关', 'error');
      return;
    }
    const destination = artKind === 'background' ? 'background' : 'avatar';
    const placeholder = createImagePlaceholder(
      { authorId: contact.id, destination, prompt: '' },
      settings.phoneApi.enabled ? 'prompting' : 'generating',
    );
    if (!placeholder) {
      showToast(root, `相册已达到 ${MAX_GALLERY_ITEMS} 个项目，请先整理后再生成图片`, 'error');
      return;
    }
    render(root);
    let result = null;
    if (settings.phoneApi.enabled) {
      result = await runCoordinator(root, 'contact-art', {
        contactId,
        artKind,
        imagePlaceholderId: placeholder.id,
      });
    }
    const coordinatorCreatedImage = (result?.imageJobs || []).some((job) => String(job?.prompt || '').trim());
    const placeholderAfterCoordinator = getChatState().gallery.find((entry) => entry.id === placeholder.id);
    if (!coordinatorCreatedImage || placeholderAfterCoordinator?.status === 'prompting') {
      await processImageJob(
        {
          authorId: contact.id,
          destination,
          prompt: contactArtFallbackPrompt(contact, artKind),
        },
        { placeholderId: placeholder.id },
      );
    }
    render(root);
    const item = getChatState().gallery.find((entry) => entry.id === placeholder.id);
    if (item?.status === 'ready') {
      showToast(root, artKind === 'background' ? '背景墙已生成并应用' : '头像已生成并应用');
    } else {
      showToast(root, item?.error || '生图失败，请检查生图接口设置', 'error');
    }
  }

  async function chooseContactBackground(root, contactId) {
    const candidates = getChatState().gallery
      .filter((item) => item.url)
      .slice(0, 6)
      .map((item) => ({ id: item.id, url: item.url, prompt: item.prompt }));
    if (!candidates.length) {
      showToast(root, '请先向相册上传至少一张图片', 'error');
      return;
    }
    const result = await runCoordinator(root, 'choose-background', {
      contactId,
      visionCandidates: candidates,
    });
    if (result) showToast(root, '识图 AI 已完成背景墙选择');
  }

  function clearPendingPrompt() {
    getContext()?.setExtensionPrompt?.(PROMPT_KEY, '', 1, 0, false, 0);
  }

  function renderAttachedPhoneEvents(messageId) {
    const context = getContext();
    const attachment = context?.chat?.[messageId]?.extra?.tavern_pocket;
    const messageElement = document.querySelector(`.mes[mesid="${messageId}"]`);
    if (!messageElement) return;
    messageElement.querySelector('.tp-inline-phone-events')?.remove();
    if (!attachment?.events?.length) return;
    const target = messageElement.querySelector('.mes_text') || messageElement;
    const wrapper = document.createElement(isPhoneFoldEnabled() ? 'details' : 'div');
    wrapper.className = 'tp-inline-phone-events';
    if (wrapper instanceof HTMLDetailsElement) {
      const summary = document.createElement('summary');
      summary.textContent = `📱 本轮手机内容（${attachment.events.length}）`;
      wrapper.append(summary);
    } else {
      const title = document.createElement('div');
      title.className = 'tp-inline-phone-events__title';
      title.textContent = `📱 本轮手机内容（${attachment.events.length}）`;
      wrapper.append(title);
    }
    const list = document.createElement('div');
    list.className = 'tp-inline-phone-events__list';
    for (const section of groupedPhoneEvents(attachment.events)) {
      const group = document.createElement('section');
      group.className = `tp-inline-phone-events__group tp-inline-phone-events__group--${section.key}`;
      const heading = document.createElement('h4');
      heading.textContent = `${section.label}（${section.events.length}）`;
      group.append(heading);
      for (const event of section.events) {
        const item = document.createElement('p');
        item.textContent = pendingEventsText([event]);
        group.append(item);
      }
      list.append(group);
    }
    wrapper.append(list);
    target.append(wrapper);
  }

  function renderAllAttachedPhoneEvents() {
    for (let index = 0; index < (getContext()?.chat?.length || 0); index += 1) {
      renderAttachedPhoneEvents(index);
    }
  }

  function storyEventKey(messageId) {
    const context = getContext();
    const message = context?.chat?.[messageId];
    return `${context?.chatId || 'chat'}:${messageId}:${message?.swipe_id ?? 0}:${String(message?.mes || '').length}`;
  }

  function scheduleStoryObservation(root, messageId, type) {
    if (type === 'quiet' || type === 'impersonate') return;
    const settings = getGlobalSettings();
    if (!settings.phoneApi.enabled || !settings.phoneApi.autoObserve) return;
    const state = getChatState();
    const key = storyEventKey(messageId);
    if (
      state.processedStoryIds.includes(key) ||
      key === activeStoryKey ||
      queuedStoryPayloads.some((item) => item.storyKey === key)
    ) {
      return;
    }
    window.setTimeout(() => runCoordinator(root, 'story', { triggerMessageId: messageId, storyKey: key }), 120);
  }

  function bindRuntimeEvents(root) {
    const context = getContext();
    if (!context?.eventSource || !context?.eventTypes) return;

    const bind = (event, handler) => {
      if (!event) return;
      context.eventSource.on(event, handler);
      runtimeListeners.push({ event, handler });
    };

    bind(context.eventTypes.CHARACTER_MESSAGE_RENDERED, (messageId, type) =>
      scheduleStoryObservation(root, messageId, type),
    );
    bind(context.eventTypes.MESSAGE_SENT, (messageId) => attachPendingEventsToUserMessage(messageId));
    bind(context.eventTypes.USER_MESSAGE_RENDERED, (messageId) => renderAttachedPhoneEvents(messageId));
    bind(context.eventTypes.MESSAGE_EDITED, (messageId) => {
      if (getContext()?.chat?.[messageId]?.is_user) restoreAttachedPhonePrompt(messageId);
      window.setTimeout(() => renderAttachedPhoneEvents(messageId), 0);
    });
    bind(context.eventTypes.MESSAGE_UPDATED, (messageId) => {
      if (getContext()?.chat?.[messageId]?.is_user) restoreAttachedPhonePrompt(messageId);
      window.setTimeout(() => renderAttachedPhoneEvents(messageId), 0);
    });
    bind(context.eventTypes.MESSAGE_SWIPED, (messageId) => {
      restoreAttachedPhonePrompt(Number(messageId) - 1);
      window.setTimeout(renderAllAttachedPhoneEvents, 0);
    });
    bind(context.eventTypes.MESSAGE_DELETED, () => window.setTimeout(renderAllAttachedPhoneEvents, 0));
    bind(context.eventTypes.GENERATION_ENDED, () => {
      clearPendingPrompt();
      window.setTimeout(renderAllAttachedPhoneEvents, 0);
    });
    bind(context.eventTypes.CHAT_CHANGED, () => {
      clearPendingPrompt();
      ui.activeContactId = null;
      ui.commTab = 'messages';
      render(root);
      window.setTimeout(renderAllAttachedPhoneEvents, 100);
    });
  }

  function handleInput(event, root) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;

    if (target.matches('[data-tp-search]')) {
      ui.search = target.value;
      const active = document.activeElement === target;
      render(root);
      if (active) {
        const next = root.querySelector('[data-tp-search]');
        next?.focus();
        next?.setSelectionRange(ui.search.length, ui.search.length);
      }
      return;
    }

    if (target.dataset.tpThreadDraft) {
      getChatState().drafts[target.dataset.tpThreadDraft] = target.value;
      saveChatState();
      return;
    }

    if (target.hasAttribute('data-tp-feed-draft')) {
      getChatState().feedDraft = target.value;
      saveChatState();
      return;
    }

    if (target.dataset.tpCommentDraft) {
      getChatState().commentDrafts[target.dataset.tpCommentDraft] = target.value;
      saveChatState();
      return;
    }

    if (target.dataset.tpSummaryTitle) {
      const summary = getChatState().summaries.find((item) => item.id === target.dataset.tpSummaryTitle);
      if (summary) summary.title = target.value;
      saveChatState();
      return;
    }

    if (target.dataset.tpSummaryText) {
      const summary = getChatState().summaries.find((item) => item.id === target.dataset.tpSummaryText);
      if (summary) summary.text = target.value;
      saveChatState();
      return;
    }

    if (target.hasAttribute('data-tp-image-worldbook-text')) return;

    if (target.dataset.tpApiSecret) {
      const kind = target.dataset.tpApiSecret;
      if (target.value.trim()) setSessionSecret(kind, target.value.trim());
      if (kind === 'phone') getGlobalSettings().phoneApi.connected = false;
      if (kind.startsWith('image:')) getGlobalSettings().imageApi.connected = false;
      apiRuntime[kind === 'phone' ? 'phone' : 'image'] = { phase: 'idle', message: '', startedAt: 0 };
      return;
    }

    if (target.dataset.tpGlobalPath) {
      if (target.dataset.tpGlobalPath === 'imageApi.transport') return;
      const value = target.type === 'number' ? Number(target.value) : target.value;
      setPath(getGlobalSettings(), target.dataset.tpGlobalPath, value);
      if (target.dataset.tpGlobalPath.startsWith('imageApi.') && target.dataset.tpGlobalPath !== 'imageApi.transport') {
        syncActiveImageProvider();
      }
      saveGlobalSettings();
      if (['imageApi.comfyWorkflow'].includes(target.dataset.tpGlobalPath)) return;
    }

    if (target.dataset.tpChatPath) {
      setPath(getChatState(), target.dataset.tpChatPath, target.value);
      saveChatState();
    }
  }

  function handleChange(event, root) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;

    if (target.type === 'file') {
      handleFileInput(target, root);
      return;
    }

    if (target.dataset.tpGlobalPath) {
      let value =
        target.type === 'checkbox' ? target.checked : target.type === 'number' ? Number(target.value) : target.value;
      if (target.dataset.tpGlobalPath === 'contextTurns') value = Math.min(50, Math.max(1, value || 1));
      if (target.dataset.tpGlobalPath === 'phoneApi.maxTokens') {
        value = Math.min(30000, Math.max(256, value || 4096));
      }
      if (target.dataset.tpGlobalPath === 'phoneApi.timeoutSeconds') {
        value = Math.min(180, Math.max(10, value || 45));
      }
      if (target.dataset.tpGlobalPath === 'imageApi.timeoutSeconds') {
        value = Math.min(180, Math.max(10, value || 20));
      }
      const globalSettings = getGlobalSettings();
      if (target.dataset.tpGlobalPath === 'imageApi.transport') {
        activateImageProvider(globalSettings.imageApi, value);
      } else {
        setPath(globalSettings, target.dataset.tpGlobalPath, value);
        if (target.dataset.tpGlobalPath.startsWith('imageApi.')) syncActiveImageProvider(globalSettings.imageApi);
      }
      if (
        ['phoneApi.transport', 'phoneApi.profileId', 'phoneApi.url', 'phoneApi.model'].includes(
          target.dataset.tpGlobalPath,
        )
      ) {
        globalSettings.phoneApi.connected = false;
        apiRuntime.phone = { phase: 'idle', message: '', startedAt: 0 };
      }
      if (
        [
          'imageApi.transport',
          'imageApi.url',
          'imageApi.model',
          'imageApi.comfyWorkflow',
          'imageApi.naiSampler',
          'imageApi.naiSteps',
        ].includes(target.dataset.tpGlobalPath)
      ) {
        globalSettings.imageApi.connected = false;
        apiRuntime.image = { phase: 'idle', message: '', startedAt: 0 };
      }
      saveGlobalSettings();
      if (target.dataset.tpGlobalPath === 'theme') {
        root.dataset.tpTheme = value;
        return;
      }
      if (target.dataset.tpGlobalPath === 'accent') {
        root.dataset.tpAccent = value;
        return;
      }
      if (target.dataset.tpGlobalPath === 'visualStyle') {
        root.dataset.tpVisualStyle = value;
        return;
      }
      render(root);
      return;
    }

    if (target.dataset.tpAction === 'toggle-regex') {
      const rule = getGlobalSettings().regexRules.find((item) => item.id === target.dataset.tpRegexId);
      if (rule) rule.enabled = target.checked;
      saveGlobalSettings();
      return;
    }

    if (target.dataset.tpAction === 'toggle-preset') {
      const preset = activePresetRules().find((item) => item.id === target.dataset.tpPresetId);
      if (preset) preset.enabled = target.checked;
      saveGlobalSettings();
      return;
    }

    if (target.dataset.tpAction === 'toggle-image-rule') {
      const entry = getGlobalSettings().imageWorldBook.entries.find(
        (item) => item.id === target.dataset.tpImageRuleId,
      );
      if (entry) entry.enabled = target.checked;
      saveGlobalSettings();
      return;
    }

    if (target.dataset.tpAction === 'select-preset-set') {
      const settings = getGlobalSettings();
      if (settings.presetLibrary.some((item) => item.id === target.value)) {
        settings.activePresetId = target.value;
        settings.presets = activePresetRules(settings);
        saveGlobalSettings();
        render(root);
      }
    }
  }

  async function handleClick(event, root) {
    const button = event.target.closest('[data-tp-action]');
    if (!(button instanceof HTMLElement) || !root.contains(button)) return;
    const action = button.dataset.tpAction;

    if (action === 'open') {
      if (launcherDraggedRecently) return;
      return openPhone(root);
    }
    if (action === 'close') return closePhone(root);
    if (action === 'import-current-character') return importCurrentCharacter(root);
    if (action === 'home') {
      ui.view = 'home';
      ui.activeContactId = null;
      ui.activeGroupId = null;
      ui.contactProfileId = null;
      ui.plusMenuOpen = false;
      ui.settingsOpen = '';
      ui.search = '';
      return render(root);
    }
    if (action === 'open-app') {
      ui.view = button.dataset.tpApp || 'home';
      if (ui.view !== 'about') ui.settingsOpen = '';
      return render(root);
    }
    if (action === 'toggle-settings-section') {
      const currentSection = button.closest('details');
      root.querySelectorAll('.tp-settings-section').forEach((section) => {
        if (section !== currentSection) section.open = false;
      });
      ui.settingsOpen = currentSection?.open ? '' : button.dataset.tpSectionId || '';
      return;
    }
    if (action === 'comm-tab') {
      ui.commTab = button.dataset.tpTab || 'messages';
      ui.feedAuthorFilter = '';
      ui.search = '';
      return render(root);
    }
    if (action === 'open-thread') {
      ui.activeContactId = button.dataset.tpContactId;
      ui.activeGroupId = null;
      ui.contactProfileId = null;
      return render(root);
    }
    if (action === 'open-contact-home') {
      ui.contactProfileId = button.dataset.tpContactId;
      ui.activeContactId = null;
      ui.activeGroupId = null;
      return render(root);
    }
    if (action === 'open-group-thread') {
      ui.activeGroupId = button.dataset.tpGroupId;
      ui.activeContactId = null;
      ui.contactProfileId = null;
      return render(root);
    }
    if (action === 'back-to-communication') {
      ui.activeContactId = null;
      ui.activeGroupId = null;
      ui.contactProfileId = null;
      return render(root);
    }
    if (action === 'edit-profile') return openModal(root, 'profile');
    if (action === 'toggle-plus-menu') {
      ui.plusMenuOpen = !ui.plusMenuOpen;
      return render(root);
    }
    if (action === 'add-contact') {
      ui.plusMenuOpen = false;
      return openModal(root, 'contact');
    }
    if (action === 'edit-contact') return openModal(root, 'contact', button.dataset.tpContactId);
    if (action === 'add-group') {
      ui.plusMenuOpen = false;
      return openModal(root, 'group');
    }
    if (action === 'close-modal') return closeModal(root);
    if (action === 'save-profile') return saveProfileFromModal(root);
    if (action === 'save-contact') return saveContactFromModal(root);
    if (action === 'save-group') return saveGroupFromModal(root);
    if (action === 'accept-friend-request') {
      return acceptFriendRequest(root, button.dataset.tpFriendRequestId);
    }
    if (action === 'reject-friend-request') {
      return rejectFriendRequest(root, button.dataset.tpFriendRequestId);
    }
    if (action === 'shuffle-contact-wall') {
      const select = root.querySelector('#tp-modal-contact-wall');
      if (!select) return;
      const values = ['aurora', 'ocean', 'dusk', 'forest', 'mono'].filter(
        (value) => value !== select.value,
      );
      select.value = values[Math.floor(Math.random() * values.length)] || 'aurora';
      return showToast(root, '已随机选择一个默认背景，保存后生效');
    }
    if (action === 'queue-message') return queueMessage(root, button.dataset.tpContactId, 'contact');
    if (action === 'queue-group-message') return queueMessage(root, button.dataset.tpGroupId, 'group');
    if (action === 'toggle-message-menu') {
      ui.messageMenuId = ui.messageMenuId === button.dataset.tpMessageId ? '' : button.dataset.tpMessageId;
      return render(root);
    }
    if (action === 'recall-message') {
      return recallMessage(root, button.dataset.tpThreadId, button.dataset.tpMessageId);
    }
    if (action === 'batch-send') return sendBatch(root);
    if (action === 'defer-batch') return deferBatchToStory(root);
    if (action === 'toggle-feed-composer') {
      ui.feedComposerOpen = !ui.feedComposerOpen;
      return render(root);
    }
    if (action === 'stage-post') return stagePost(root);
    if (action === 'stage-comment') return stageComment(root, button.dataset.tpFeedId);
    if (action === 'toggle-like') return toggleLike(root, button.dataset.tpFeedId);
    if (action === 'open-contact-dynamic') {
      ui.contactProfileId = null;
      ui.activeContactId = null;
      ui.commTab = 'dynamic';
      ui.feedAuthorFilter = button.dataset.tpContactId;
      return render(root);
    }
    if (action === 'clear-feed-filter') {
      ui.feedAuthorFilter = '';
      return render(root);
    }
    if (action === 'gallery-tab') {
      ui.galleryTab = button.dataset.tpGalleryTab || 'ai';
      return render(root);
    }
    if (action === 'add-sticker') return openModal(root, 'sticker');
    if (action === 'save-sticker') return saveStickerFromModal(root);
    if (action === 'delete-sticker') {
      getChatState().stickers = getChatState().stickers.filter(
        (sticker) => sticker.id !== button.dataset.tpStickerId,
      );
      saveChatState();
      return render(root);
    }
    if (action === 'delete-gallery-item') {
      const state = getChatState();
      const item = state.gallery.find((entry) => entry.id === button.dataset.tpGalleryId);
      if (!item || !window.confirm('确定删除这张图片吗？删除后无法撤销。')) return;
      state.gallery = state.gallery.filter((entry) => entry.id !== item.id);
      for (const feed of state.feed) {
        feed.images = (feed.images || []).filter(
          (image) => image.url !== item.url || image.prompt !== item.prompt,
        );
      }
      for (const contact of state.contacts) {
        if (item.url && contact.avatar === item.url) contact.avatar = '';
        if (item.url && contact.background === item.url) contact.background = '';
        if (contact.id === item.authorId && ['avatar', 'background'].includes(item.destination)) {
          setContactArtStatus(contact, item.destination, '');
        }
      }
      saveChatState();
      render(root);
      return showToast(root, '图片已删除');
    }
    if (action === 'add-summary') return addSummary(root);
    if (action === 'save-summaries') return saveSummaries(root);
    if (action === 'generate-summary-range') return generateSummaryRange(root);
    if (action === 'delete-summary') {
      const state = getChatState();
      state.summaries = state.summaries.filter((item) => item.id !== button.dataset.tpSummaryId);
      if (!state.summaries.length) addSummary(root);
      else {
        saveChatState();
        render(root);
      }
      return;
    }
    if (action === 'generate-contact-art') {
      return generateContactArt(root, button.dataset.tpContactId, button.dataset.tpArtKind);
    }
    if (action === 'modal-generate-contact-art') {
      const { tpContactId: contactId, tpArtKind: artKind } = button.dataset;
      closeModal(root);
      return generateContactArt(root, contactId, artKind);
    }
    if (action === 'choose-contact-background') {
      return chooseContactBackground(root, button.dataset.tpContactId);
    }
    if (action === 'modal-choose-contact-background') {
      const contactId = button.dataset.tpContactId;
      closeModal(root);
      return chooseContactBackground(root, contactId);
    }
    if (action === 'edit-preset') return openModal(root, 'preset', button.dataset.tpPresetId);
    if (action === 'add-preset') return openModal(root, 'preset');
    if (action === 'save-preset') return savePresetFromModal(root);
    if (action === 'add-preset-set') return openModal(root, 'preset-set');
    if (action === 'save-preset-set') return savePresetSetFromModal(root);
    if (action === 'delete-preset-set') {
      const settings = getGlobalSettings();
      if (settings.presetLibrary.length <= 1) {
        return showToast(root, '至少需要保留一套预设', 'error');
      }
      const current = activePresetSet(settings);
      settings.presetLibrary = settings.presetLibrary.filter((item) => item.id !== current?.id);
      settings.activePresetId = settings.presetLibrary[0].id;
      settings.presets = activePresetRules(settings);
      saveGlobalSettings();
      render(root);
      return showToast(root, `已删除预设“${current?.name || ''}”`);
    }
    if (action === 'delete-preset') {
      const settings = getGlobalSettings();
      const current = activePresetSet(settings);
      if (current) current.rules = current.rules.filter((preset) => preset.id !== button.dataset.tpPresetId);
      settings.presets = activePresetRules(settings);
      saveGlobalSettings();
      return render(root);
    }
    if (action === 'edit-image-rule') {
      return openModal(root, 'image-rule', button.dataset.tpImageRuleId);
    }
    if (action === 'add-image-rule') return openModal(root, 'image-rule');
    if (action === 'save-image-rule') return saveImageRuleFromModal(root);
    if (action === 'delete-image-rule') {
      const settings = getGlobalSettings();
      settings.imageWorldBook.entries = settings.imageWorldBook.entries.filter(
        (entry) => entry.id !== button.dataset.tpImageRuleId,
      );
      saveGlobalSettings();
      return render(root);
    }
    if (action === 'edit-regex') return openModal(root, 'regex', button.dataset.tpRegexId);
    if (action === 'add-regex') return openModal(root, 'regex');
    if (action === 'save-regex') return saveRegexFromModal(root);
    if (action === 'delete-regex') {
      getGlobalSettings().regexRules = getGlobalSettings().regexRules.filter(
        (rule) => rule.id !== button.dataset.tpRegexId,
      );
      saveGlobalSettings();
      return render(root);
    }
    if (action === 'export-image-book') return exportImageWorldBook(root);
    if (action === 'export-presets') return exportPresets(root);
    if (action === 'clear-wallpaper') {
      getGlobalSettings().wallpaper = '';
      saveGlobalSettings();
      return render(root);
    }
    if (action === 'reset-phone-position') return resetPhonePosition(root);
    if (action === 'fetch-phone-models') return fetchPhoneModels(root);
    if (action === 'fetch-image-models') return fetchImageModels(root);
    if (action === 'connect-image-api') return connectImageApi(root);
    if (action === 'connect-phone-api') return connectPhoneApi(root);
    if (action === 'test-phone-api') {
      return testPhoneApi(root);
    }
    if (action === 'test-image-tag') {
      const parsed = extractImageJobs(
        '普通文本 [IMAGE]{"authorId":"contact-id","destination":"gallery","prompt":"night city portrait"}[/IMAGE]',
      );
      return showToast(
        root,
        parsed.jobs.length === 1 ? 'IMAGE 兼容标签解析正常' : 'IMAGE 标签解析失败',
        parsed.jobs.length === 1 ? 'success' : 'error',
      );
    }
  }

  function initialize() {
    if (document.getElementById(ROOT_ID)) return;
    document.body.insertAdjacentHTML('beforeend', createRootMarkup());
    const root = document.getElementById(ROOT_ID);
    if (!root) return;

    render(root);
    updateClock(root);
    bindRuntimeEvents(root);
    bindPhoneDragging(root);
    bindLauncherDragging(root);
    installSillyTavernNavEntry(root);
    navObserver = new MutationObserver(() => installSillyTavernNavEntry(root));
    navObserver.observe(document.body, { childList: true, subtree: true });
    resizeHandler = () => {
      applySavedWindowPosition(root);
      applySavedLauncherPosition(root);
    };
    window.addEventListener('resize', resizeHandler);

    root.addEventListener('click', (event) => handleClick(event, root));
    root.addEventListener('input', (event) => handleInput(event, root));
    root.addEventListener('change', (event) => handleChange(event, root));
    root.querySelector('[data-tp-modal]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeModal(root);
    });
    documentKeydownHandler = (event) => {
      if (event.key === 'Escape' && root.classList.contains('tp-root--open')) {
        if (root.querySelector('[data-tp-modal]')?.open) closeModal(root);
        else closePhone(root);
      }
    };
    document.addEventListener('keydown', documentKeydownHandler);

    clockTimer = window.setInterval(() => updateClock(root), 30_000);
    window.setTimeout(renderAllAttachedPhoneEvents, 200);
    window.setTimeout(() => migrateEmbeddedMedia(root), 260);
    console.info(`[${MODULE_ID}] 酒馆小手机 ${VERSION} 已加载。`);
  }

  function cleanUp() {
    window.clearInterval(clockTimer);
    window.clearInterval(apiStatusTimer);
    window.clearTimeout(toastTimer);
    navObserver?.disconnect();
    if (resizeHandler) window.removeEventListener('resize', resizeHandler);
    if (documentKeydownHandler) document.removeEventListener('keydown', documentKeydownHandler);
    const context = getContext();
    for (const { event, handler } of runtimeListeners) {
      context?.eventSource?.removeListener?.(event, handler);
    }
    clearPendingPrompt();
    document.getElementById(NAV_ENTRY_ID)?.remove();
    document.getElementById(ROOT_ID)?.remove();
  }

  window.addEventListener('pagehide', cleanUp, { once: true });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
