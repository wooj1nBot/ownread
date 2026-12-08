import type { UiLanguage } from '@/core/types';

export const UI_LANGUAGE_OPTIONS: Array<{ value: UiLanguage; label: string }> = [
  { value: 'ko', label: '한국어' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'es', label: 'Español' },
];

type ExtraUiLang = Exclude<UiLanguage, 'ko' | 'en'>;

/**
 * Complete native-grade UI dictionary keyed by the canonical English phrase used in t(lang, ko, en).
 */
export const UI_PHRASE_DICT: Record<ExtraUiLang, Record<string, string>> = {
  ja: {
    // Common & Layout
    'Settings': '設定',
    'Preferences': '環境設定',
    'Saved': '保存しました',
    'Save': '保存',
    'Add': '追加',
    'Use': '使用',
    'Active': '使用中',
    'Remove': '削除',
    'Open': '開く',
    'Fast': '高速',
    'Quality': '高品質',
    'Bilingual': 'バイリンガル',
    'Replace': '原文置換',
    'Original': '原文',
    'Translate': '翻訳',
    'Translating...': '翻訳中...',
    'Translating with AI...': 'AIが文脈を翻訳しています...',
    'Copy': 'コピー',
    'Copied ✓': 'コピー済み ✓',
    'Cached $0': 'キャッシュ $0',
    'Done': '完了',
    'Error': 'エラー',
    'Paused': '一時停止',
    'Retry': '再試行',
    'Close tab': 'このタブを閉じる',
    'Polish': '精細調整',
    'Polishing…': '調整中…',
    'Polished': '調整済み',
    'Refine this paragraph with the Quality model': 'この段落だけ高品質モデルで磨き上げる',
    'Listen to original pronunciation': '原文の発音を聴く',
    'Listen': '聴く',
    'Stop': '停止',
    'Loading': '生成中',
    'Playing Gemini AI voice': 'Gemini AI 音声を再生中',
    'Explain': '解説',
    'Hide': '閉じる',
    'Context & Nuance': '文脈・表現の解説',
    'Explaining...': '分析中...',
    'Explaining nuance and expressions...': '文脈と表現のニュアンスを解説しています...',
    'Connect an AI API key in OwnRead first.': '先に OwnRead で AI APIキーを接続してください。',
    'Page Summary': 'ページ要約',
    'Summarizing...': '要約中...',
    'Distilling key takeaways from this page...': '本文の要点をまとめています...',
    'Copy summary': '要約をコピー',
    'TL;DR': '要約',
    'Translating input...': '入力テキストを翻訳中...',
    'Input translated': '入力を翻訳しました',
    'Undo': '元に戻す',
    'Translated text copied to clipboard. Paste to replace.':
      '翻訳結果をクリップボードにコピーしました。貼り付けてご使用ください。',
    'Not enough readable article text on this page to summarize.':
      'このページには要約できる本文テキストが十分にありません。',

    // Popup
    'Connect your AI key': 'AI APIキーを接続',
    'Connect Google AI Pro, ChatGPT Pro, Claude Max credits, or a free Gemini key.':
      'Google AI Pro・ChatGPT Pro・Claude MaxのクレジットやGemini無料キーを1分で連携できます。',
    'Open Setup': '初期設定を開く',
    'Translate Page': 'このページを翻訳',
    'Restore Original': '原文に戻す',
    'Cannot translate this page.': 'このページでは翻訳できません。',
    'Language': '翻訳先の言語',
    'Style': '文体',
    'Selection Button': '選択翻訳ボタン',
    'Switch provider': 'プロバイダーを切り替え',
    'Add another key...': '別のAPIキーを追加...',
    'Always translate site': 'このサイトを常に翻訳',
    'Summarize this page': 'このページを要約',
    'Input Translate (Space×3)': '入力欄翻訳 (Space×3)',
    'Local · $0': 'ローカル · $0',
    'Custom API': 'カスタムAPI',

    // BudgetBar
    'Gemini Free Tier': 'Gemini 無料枠',
    'Monthly Budget': '月間予算',
    'No cap': '上限なし',
    'Cap reached · paused': '上限到達・一時停止',

    // Onboarding
    'Choose your AI provider': '接続するAIを選択',
    'Use the monthly API credits included in your existing plan.':
      '契約中のプランに含まれる月間APIクレジットで追加課金なく翻訳できます。',
    'AI Pro $10/mo · Ultra · Free tier': 'AI Pro 月$10 · Ultra · 無料枠',
    'ChatGPT Pro & Business $100+/mo': 'ChatGPT Pro · Business 月$100+',
    'Claude Max & Team $100+/mo': 'Claude Max · Team 月$100+',
    'No paid API credits?': '有料クレジットをお持ちでないですか？',
    'Start free with Gemini': 'Gemini無料キーで始める',
    'Providers': 'プロバイダー選択',
    'AI Pro · $10': 'AI Pro · $10',
    'AI Ultra': 'AI Ultra',
    'Free · $0': '無料 · $0',
    '1. Claim monthly credits': '1. 月間クレジットを受け取る',
    '2. Create API key': '2. APIキーを作成',
    '1. Create free API key': '1. 無料APIキーを作成',
    'Paste API Key': 'APIキーを貼り付け',
    'Cap': '月間上限',
    'Connecting...': '接続を確認中...',
    'Connected — Re-verify': '接続済み — 再確認',
    'Connect & Save': '接続を確認して保存',
    'Failed to test API key.': 'APIキーの接続テストに失敗しました。',
    'Translation failed.': '翻訳テストに失敗しました。',
    'Stored on-device · Direct official API calls': 'キーは端末内のみ保存・公式APIへ直接通信',
    'Translated live via your API': '接続したAPIの実際の応答です',
    'Click tabs above to preview modes': '上のタブで表示モードをプレビューできます',
    'Test with my key': '自分のキーで翻訳テスト',

    // Options tabs & fields
    'Translation': '翻訳スタイル',
    'Budget & Cache': '予算とキャッシュ',
    'Permissions': '権限と自動翻訳',
    'Setup Assistant': '初期接続ガイド',
    'API key removed.': 'APIキーを削除しました。',
    'Cache cleared.': 'キャッシュをクリアしました。',
    'Usage reset.': '使用量をリセットしました。',
    'Selection button enabled': '常時選択ボタンを有効化しました',
    'Selection button disabled': '常時選択ボタンを無効化しました',
    'Hover translate enabled': 'ホバー段落翻訳を有効化しました',
    'Hover translate disabled': 'ホバー段落翻訳を無効化しました',
    'Input translate enabled': '入力欄の即時翻訳を有効化しました',
    'Input translate disabled': '入力欄の即時翻訳を無効化しました',
    'Please enter a valid http:// or https:// Base URL.': '有効な http:// または https:// の Base URL を入力してください。',
    'Custom endpoint removed.': 'カスタムエンドポイントを削除しました。',
    'Glossary term added': '用語集に追加しました',
    'OpenAI-Compatible / Local LLM': 'OpenAI互換・ローカルLLM',
    'Supports Ollama, LM Studio (no key needed), OpenRouter, Groq & DeepSeek':
      'Ollama・LM Studio（キー不要）・OpenRouter・Groq・DeepSeek に対応',
    'API key (optional — leave blank for local Ollama)':
      'APIキー（任意 — ローカル Ollama は空欄可）',
    'Replace saved API key (leave blank to keep)...':
      '保存済みAPIキーを差し替え（空欄で維持）...',
    'Display name (e.g. Ollama)': '表示名（例: Ollama）',
    'Test & Save': '接続して保存',
    'Automatic Provider Fallback': 'プロバイダー自動フォールバック',
    'Automatically fails over to another configured provider on rate limits (429), quota exhaustion, or network errors.':
      '速度制限(429)・残高不足・ネットワークエラー時に、登録済みの別プロバイダーへ自動で切り替えます。',
    'Custom Glossary': 'カスタム用語集',
    'Pin exact translations for recurring terms. Leave domain blank to apply globally.':
      '特定の用語を希望の訳語に固定します。ドメインが空欄の場合は全サイトに適用されます。',
    'Source (e.g. hydration)': '原文（例: hydration）',
    'Target (e.g. Hydration)': '訳語（例: ハイドレーション）',
    'Domain (optional)': 'ドメイン（任意）',
    'Global': '全体',
    'Input Box Translation (Space ×3)': '入力欄の即時翻訳（Space 3回）',
    'Tap Space 3 times inside comment boxes, GitHub issues, or email editors to translate your draft in place.':
      'コメント欄・GitHub・メール入力欄でスペースを3回素早く押すと、下の言語へ即座に翻訳・置換します。',
    'Input Target Language': '入力欄の翻訳先言語',
    'Replace API key...': '新しいAPIキーに差し替え...',
    'Model': '使用モデル',
    'Model saved': 'モデルを保存しました',
    'Default Model Tier': 'デフォルトのモデル等級',
    'Preferred speed vs quality balance': '自動選択時の速度と品質のバランス',
    'Tier updated': '等級を変更しました',
    'Target Language': 'デフォルトの翻訳言語',
    'Default Layout': 'デフォルトの表示形式',
    'Reader Focus (Skip Nav & Footer)': '本文優先モード（ナビ・フッター除外）',
    'Skips navigation bars, sidebars, and footers to cut token spend by 25–40%.':
      'メニュー・サイドバー・フッターを除外してAPIトークン消費を25〜40%削減します。',
    'Pronunciation Voice': '発音読み上げ音声',
    'Uses Gemini 3.8 Flash-Lite TTS when a Gemini key is connected, with automatic browser voice fallback.':
      'Gemini キー接続時は AI 音声（3.8 Flash-Lite TTS）を優先し、未接続時はブラウザ音声へ自動切替します。',
    'AI Auto': 'AI優先',
    'Browser Free': 'ブラウザ無料',
    'Interface Language': 'インターフェース言語',
    'Style Preset': '文体プリセット',
    'Preset updated': 'プリセットを変更しました',
    'Additional Instruction': '追加の翻訳指示（任意）',
    'e.g., Keep product names in English and use concise phrasing.':
      '例：製品名は英語のまま残し、です・ます調で簡潔に訳してください。',
    'Monthly Cap (USD)': '月間上限 (USD)',
    'Reset Day (1–28)': '月次リセット日 (1〜28日)',
    'Hard Stop at 100%': '100%到達時に自動停止',
    'Stops API calls once limit is reached': '上限に達するとAPI呼び出しを即座に停止します',
    'Provider': 'プロバイダー',
    'Requests': 'リクエスト',
    'In / Out': '入力 / 出力',
    'Cost': 'コスト',
    'Local Cache (30-day TTL)': 'ローカル翻訳キャッシュ（30日間）',
    'Reset Usage': '集計をリセット',
    'Clear Cache': 'キャッシュ削除',
    'Floating Selection Button Everywhere': 'すべてのサイトで選択翻訳ボタンを表示',
    'Auto-Translate Domains': '自動翻訳ドメイン',
    'Requests permission strictly for the domains you add.':
      '登録したドメインのアクセス権限のみ個別にリクエストします。',
    'Please enter a valid domain name (e.g. news.ycombinator.com).':
      '有効なドメイン名を入力してください（例: news.ycombinator.com）。',
    'Zero servers or analytics. API keys remain in chrome.storage.local and text goes directly to your chosen official API.':
      '仲介サーバーや解析ツールは一切使用しません。APIキーは chrome.storage.local のみに保存され、翻訳テキストは選択した公式APIへ直接送信されます。',

    // Error messages
    'No AI provider is configured yet. Please complete setup first.':
      'AIプロバイダーが未設定です。先に初期設定を完了してください。',
    'Invalid API key or insufficient permissions. Please verify you copied the full key.':
      'APIキーが無効か権限が不足しています。余分な空白を含めず正しくコピーされたか確認してください。',
    'API credits exhausted or billing not activated yet. Please check your credit claim step.':
      'APIクレジット残高が不足しているか、課金設定が未有効です。クレジット受取手順を確認してください。',
    'Rate limit (429) reached. Please wait a moment and try again.':
      'リクエスト速度制限(429)に達しました。少し待ってから再度お試しください。',
    'Selected model ID is unavailable for this key. Check your model selection in Options.':
      '選択したモデルIDはこのキーで利用できません。設定画面でモデルを確認してください。',
    'Monthly safety budget cap reached. Translation paused automatically.':
      '設定した月間予算上限に達したため、翻訳を自動停止しました。',
    'Network error. Please check your internet connection.':
      'ネットワーク接続に失敗しました。インターネット接続を確認してください。',
    'An unexpected error occurred.': '予期しないエラーが発生しました。',
  },

  'zh-CN': {
    // Common & Layout
    'Settings': '设置',
    'Preferences': '偏好设置',
    'Saved': '已保存',
    'Save': '保存',
    'Add': '添加',
    'Use': '启用',
    'Active': '使用中',
    'Remove': '删除',
    'Open': '打开',
    'Fast': '快速',
    'Quality': '高质量',
    'Bilingual': '双语对照',
    'Replace': '替换原文',
    'Original': '原文',
    'Translate': '翻译',
    'Translating...': '翻译中...',
    'Translating with AI...': 'AI 正在结合上下文翻译...',
    'Copy': '复制译文',
    'Copied ✓': '已复制 ✓',
    'Cached $0': '缓存 $0',
    'Done': '完成',
    'Error': '出错',
    'Paused': '已暂停',
    'Retry': '重试',
    'Close tab': '关闭标签页',
    'Polish': '精修译文',
    'Polishing…': '精修中…',
    'Polished': '已精修',
    'Refine this paragraph with the Quality model': '仅使用高质量模型润色此段落',
    'Listen to original pronunciation': '朗读原文发音',
    'Listen': '朗读',
    'Stop': '停止',
    'Loading': '生成中',
    'Playing Gemini AI voice': '正在播放 Gemini AI 语音',
    'Explain': '讲解',
    'Hide': '收起',
    'Context & Nuance': '语境与表达讲解',
    'Explaining...': '分析中...',
    'Explaining nuance and expressions...': '正在结合语境讲解表达与术语...',
    'Connect an AI API key in OwnRead first.': '请先在 OwnRead 中连接 AI API 密钥。',
    'Page Summary': '页面摘要',
    'Summarizing...': '总结中...',
    'Distilling key takeaways from this page...': '正在提炼本页核心要点...',
    'Copy summary': '复制摘要',
    'TL;DR': '摘要',
    'Translating input...': '正在翻译输入内容...',
    'Input translated': '输入框翻译完成',
    'Undo': '撤销',
    'Translated text copied to clipboard. Paste to replace.':
      '译文已复制到剪贴板，请直接粘贴替换。',
    'Not enough readable article text on this page to summarize.':
      '当前页面可供总结的正文内容不足。',

    // Popup
    'Connect your AI key': '连接你的 AI API 密钥',
    'Connect Google AI Pro, ChatGPT Pro, Claude Max credits, or a free Gemini key.':
      '1 分钟直连 Google AI Pro、ChatGPT Pro、Claude Max 月度额度或免费 Gemini 密钥。',
    'Open Setup': '打开初始化向导',
    'Translate Page': '翻译当前页面',
    'Restore Original': '恢复原文',
    'Cannot translate this page.': '当前页面不支持翻译。',
    'Language': '目标语言',
    'Style': '译文风格',
    'Selection Button': '划词翻译按钮',
    'Switch provider': '切换提供商',
    'Add another key...': '添加其他 API 密钥...',
    'Always translate site': '始终翻译此网站',
    'Summarize this page': '一键总结本页',
    'Input Translate (Space×3)': '输入框翻译 (空格×3)',
    'Local · $0': '本地 · $0',
    'Custom API': '自定义 API',

    // BudgetBar
    'Gemini Free Tier': 'Gemini 免费额度',
    'Monthly Budget': '月度预算',
    'No cap': '无上限',
    'Cap reached · paused': '已达上限 · 已暂停',

    // Onboarding
    'Choose your AI provider': '选择要连接的 AI',
    'Use the monthly API credits included in your existing plan.':
      '直接使用现有订阅附带的月度 API 额度，无需额外付费。',
    'AI Pro $10/mo · Ultra · Free tier': 'AI Pro 月$10 · Ultra · 免费额度',
    'ChatGPT Pro & Business $100+/mo': 'ChatGPT Pro · Business 月$100+',
    'Claude Max & Team $100+/mo': 'Claude Max · Team 月$100+',
    'No paid API credits?': '没有付费 API 额度？',
    'Start free with Gemini': '使用免费 Gemini 密钥开始',
    'Providers': '重新选择提供商',
    'AI Pro · $10': 'AI Pro · $10',
    'AI Ultra': 'AI Ultra',
    'Free · $0': '免费 · $0',
    '1. Claim monthly credits': '1. 领取月度 API 额度',
    '2. Create API key': '2. 创建 API 密钥',
    '1. Create free API key': '1. 创建免费 API 密钥',
    'Paste API Key': '粘贴 API 密钥',
    'Cap': '月上限',
    'Connecting...': '正在验证连接...',
    'Connected — Re-verify': '已连接 — 重新验证',
    'Connect & Save': '验证连接并保存',
    'Failed to test API key.': 'API 密钥连接测试失败。',
    'Translation failed.': '翻译测试失败。',
    'Stored on-device · Direct official API calls': '密钥仅保存在本地 · 直连官方 API',
    'Translated live via your API': '来自你所连 API 的实时译文',
    'Click tabs above to preview modes': '点击上方标签预览双语与替换效果',
    'Test with my key': '用我的密钥测试翻译',

    // Options tabs & fields
    'Translation': '翻译风格',
    'Budget & Cache': '预算与缓存',
    'Permissions': '权限与自动翻译',
    'Setup Assistant': '初始化向导',
    'API key removed.': '已删除 API 密钥。',
    'Cache cleared.': '已清空本地缓存。',
    'Usage reset.': '已重置用量统计。',
    'Selection button enabled': '已开启全局划词按钮',
    'Selection button disabled': '已关闭全局划词按钮',
    'Hover translate enabled': '已开启悬停单段翻译',
    'Hover translate disabled': '已关闭悬停单段翻译',
    'Input translate enabled': '已开启输入框翻译',
    'Input translate disabled': '已关闭输入框翻译',
    'Please enter a valid http:// or https:// Base URL.': '请输入有效的 http:// 或 https:// Base URL。',
    'Custom endpoint removed.': '已移除自定义端点。',
    'Glossary term added': '已添加至术语表',
    'OpenAI-Compatible / Local LLM': 'OpenAI 兼容 · 本地模型',
    'Supports Ollama, LM Studio (no key needed), OpenRouter, Groq & DeepSeek':
      '支持 Ollama、LM Studio（免密钥）、OpenRouter、Groq 与 DeepSeek',
    'API key (optional — leave blank for local Ollama)':
      'API 密钥（可选 — 本地 Ollama 留空即可）',
    'Replace saved API key (leave blank to keep)...':
      '替换已保存的 API 密钥（留空则保留）...',
    'Display name (e.g. Ollama)': '显示名称（如 Ollama）',
    'Test & Save': '测试并保存',
    'Automatic Provider Fallback': '提供商自动故障转移',
    'Automatically fails over to another configured provider on rate limits (429), quota exhaustion, or network errors.':
      '遇到限速 (429)、额度耗尽或网络错误时，自动切换至已配置的其他提供商。',
    'Custom Glossary': '自定义术语表',
    'Pin exact translations for recurring terms. Leave domain blank to apply globally.':
      '为专有名词固定目标译文；域名留空则全局生效。',
    'Source (e.g. hydration)': '原文术语（如 hydration）',
    'Target (e.g. Hydration)': '目标译文（如 水合）',
    'Domain (optional)': '域名（可选）',
    'Global': '全局',
    'Input Box Translation (Space ×3)': '输入框即时翻译（连按 3 次空格）',
    'Tap Space 3 times inside comment boxes, GitHub issues, or email editors to translate your draft in place.':
      '在评论框、GitHub 或邮件编辑器中快速连按 3 次空格，即可就地翻译为下方语言。',
    'Input Target Language': '输入框目标语言',
    'Replace API key...': '替换为新的 API 密钥...',
    'Model': '使用模型',
    'Model saved': '已保存模型设置',
    'Default Model Tier': '默认模型档位',
    'Preferred speed vs quality balance': '自动选择时的速度与质量平衡',
    'Tier updated': '已更新模型档位',
    'Target Language': '默认目标语言',
    'Default Layout': '默认显示方式',
    'Reader Focus (Skip Nav & Footer)': '正文优先模式（跳过导航与页脚）',
    'Skips navigation bars, sidebars, and footers to cut token spend by 25–40%.':
      '跳过导航栏、侧边栏和页脚，可减少 25%–40% 的 API Token 消耗。',
    'Pronunciation Voice': '朗读语音引擎',
    'Uses Gemini 3.8 Flash-Lite TTS when a Gemini key is connected, with automatic browser voice fallback.':
      '连接 Gemini 密钥时优先使用 AI 语音（3.8 Flash-Lite TTS），未连接时自动回退至浏览器免费语音。',
    'AI Auto': 'AI 优先',
    'Browser Free': '浏览器免费',
    'Interface Language': '界面语言',
    'Style Preset': '文风预设',
    'Preset updated': '已切换文风预设',
    'Additional Instruction': '附加翻译指令（可选）',
    'e.g., Keep product names in English and use concise phrasing.':
      '例如：产品名保留英文，译文尽量简洁自然。',
    'Monthly Cap (USD)': '月度上限 (USD)',
    'Reset Day (1–28)': '每月重置日 (1–28)',
    'Hard Stop at 100%': '达到 100% 自动停止',
    'Stops API calls once limit is reached': '超出设定上限后立即停止 API 请求',
    'Provider': '提供商',
    'Requests': '请求数',
    'In / Out': '输入 / 输出',
    'Cost': '费用',
    'Local Cache (30-day TTL)': '本地翻译缓存（30 天）',
    'Reset Usage': '重置统计',
    'Clear Cache': '清空缓存',
    'Floating Selection Button Everywhere': '在所有网站常驻划词翻译按钮',
    'Auto-Translate Domains': '自动翻译域名',
    'Requests permission strictly for the domains you add.':
      '仅针对你手动添加的域名申请访问权限。',
    'Please enter a valid domain name (e.g. news.ycombinator.com).':
      '请输入有效的域名（例如 news.ycombinator.com）。',
    'Zero servers or analytics. API keys remain in chrome.storage.local and text goes directly to your chosen official API.':
      '无任何中转服务器与数据统计。API 密钥仅保存在 chrome.storage.local，待翻译文本直连你选择的官方 API。',

    // Error messages
    'No AI provider is configured yet. Please complete setup first.':
      '尚未配置 AI 提供商，请先完成初始化设置。',
    'Invalid API key or insufficient permissions. Please verify you copied the full key.':
      'API 密钥无效或权限不足，请检查是否完整复制且无多余空格。',
    'API credits exhausted or billing not activated yet. Please check your credit claim step.':
      'API 额度不足或账单尚未激活，请检查月度额度领取步骤。',
    'Rate limit (429) reached. Please wait a moment and try again.':
      '已触发请求频率限制 (429)，请稍候片刻重试。',
    'Selected model ID is unavailable for this key. Check your model selection in Options.':
      '当前密钥无法访问所选模型，请在设置中切换模型。',
    'Monthly safety budget cap reached. Translation paused automatically.':
      '已达到设定的月度预算上限，翻译已自动暂停。',
    'Network error. Please check your internet connection.':
      '网络连接失败，请检查网络或代理设置。',
    'An unexpected error occurred.': '发生未知错误。',
  },

  'zh-TW': {
    // Common & Layout
    'Settings': '設定',
    'Preferences': '偏好設定',
    'Saved': '已儲存',
    'Save': '儲存',
    'Add': '新增',
    'Use': '使用',
    'Active': '使用中',
    'Remove': '移除',
    'Open': '開啟',
    'Fast': '快速',
    'Quality': '高品質',
    'Bilingual': '雙語對照',
    'Replace': '取代原文',
    'Original': '原文',
    'Translate': '翻譯',
    'Translating...': '翻譯中...',
    'Translating with AI...': 'AI 正在依據上下文翻譯...',
    'Copy': '複製譯文',
    'Copied ✓': '已複製 ✓',
    'Cached $0': '快取 $0',
    'Done': '完成',
    'Error': '錯誤',
    'Paused': '已暫停',
    'Retry': '重試',
    'Close tab': '關閉分頁',
    'Polish': '精修譯文',
    'Polishing…': '精修中…',
    'Polished': '已精修',
    'Refine this paragraph with the Quality model': '僅使用高品質模型潤飾此段落',
    'Listen to original pronunciation': '朗讀原文發音',
    'Listen': '朗讀',
    'Stop': '停止',
    'Loading': '生成中',
    'Playing Gemini AI voice': '正在播放 Gemini AI 語音',
    'Explain': '解說',
    'Hide': '收合',
    'Context & Nuance': '語境與表達解說',
    'Explaining...': '分析中...',
    'Explaining nuance and expressions...': '正在結合語境解說表達與術語...',
    'Connect an AI API key in OwnRead first.': '請先在 OwnRead 中連接 AI API 金鑰。',
    'Page Summary': '頁面摘要',
    'Summarizing...': '摘要中...',
    'Distilling key takeaways from this page...': '正在整理本頁核心重點...',
    'Copy summary': '複製摘要',
    'TL;DR': '摘要',
    'Translating input...': '正在翻譯輸入內容...',
    'Input translated': '輸入框翻譯完成',
    'Undo': '復原',
    'Translated text copied to clipboard. Paste to replace.':
      '譯文已複製到剪貼簿，請直接貼上取代。',
    'Not enough readable article text on this page to summarize.':
      '此頁面可供摘要的正文內容不足。',

    // Popup
    'Connect your AI key': '連接你的 AI API 金鑰',
    'Connect Google AI Pro, ChatGPT Pro, Claude Max credits, or a free Gemini key.':
      '1 分鐘直連 Google AI Pro、ChatGPT Pro、Claude Max 每月額度或免費 Gemini 金鑰。',
    'Open Setup': '開啟初始設定',
    'Translate Page': '翻譯此頁面',
    'Restore Original': '還原原文',
    'Cannot translate this page.': '此頁面無法執行翻譯。',
    'Language': '目標語言',
    'Style': '譯文風格',
    'Selection Button': '選取翻譯按鈕',
    'Switch provider': '切換供應商',
    'Add another key...': '新增其他 API 金鑰...',
    'Always translate site': '總是翻譯此網站',
    'Summarize this page': '一鍵摘要本頁',
    'Input Translate (Space×3)': '輸入框翻譯 (空白鍵×3)',
    'Local · $0': '本機 · $0',
    'Custom API': '自訂 API',

    // BudgetBar
    'Gemini Free Tier': 'Gemini 免費方案',
    'Monthly Budget': '每月預算',
    'No cap': '無上限',
    'Cap reached · paused': '已達上限 · 已暫停',

    // Onboarding
    'Choose your AI provider': '選擇要連接的 AI',
    'Use the monthly API credits included in your existing plan.':
      '直接使用現有訂閱附帶的每月 API 額度，無須額外付費。',
    'AI Pro $10/mo · Ultra · Free tier': 'AI Pro 月$10 · Ultra · 免費額度',
    'ChatGPT Pro & Business $100+/mo': 'ChatGPT Pro · Business 月$100+',
    'Claude Max & Team $100+/mo': 'Claude Max · Team 月$100+',
    'No paid API credits?': '沒有付費 API 額度嗎？',
    'Start free with Gemini': '使用免費 Gemini 金鑰開始',
    'Providers': '重新選擇供應商',
    'AI Pro · $10': 'AI Pro · $10',
    'AI Ultra': 'AI Ultra',
    'Free · $0': '免費 · $0',
    '1. Claim monthly credits': '1. 領取每月 API 額度',
    '2. Create API key': '2. 建立 API 金鑰',
    '1. Create free API key': '1. 建立免費 API 金鑰',
    'Paste API Key': '貼上 API 金鑰',
    'Cap': '月上限',
    'Connecting...': '正在驗證連線...',
    'Connected — Re-verify': '已連線 — 重新驗證',
    'Connect & Save': '驗證連線並儲存',
    'Failed to test API key.': 'API 金鑰連線測試失敗。',
    'Translation failed.': '翻譯測試失敗。',
    'Stored on-device · Direct official API calls': '金鑰僅儲存在本機 · 直連官方 API',
    'Translated live via your API': '來自你連線 API 的即時譯文',
    'Click tabs above to preview modes': '點擊上方標籤預覽雙語與取代效果',
    'Test with my key': '用我的金鑰測試翻譯',

    // Options tabs & fields
    'Translation': '翻譯風格',
    'Budget & Cache': '預算與快取',
    'Permissions': '權限與自動翻譯',
    'Setup Assistant': '初始連線指南',
    'API key removed.': '已移除 API 金鑰。',
    'Cache cleared.': '已清除本機快取。',
    'Usage reset.': '已重設用量統計。',
    'Selection button enabled': '已開啟全域選取按鈕',
    'Selection button disabled': '已關閉全域選取按鈕',
    'Hover translate enabled': '已開啟懸停單段翻譯',
    'Hover translate disabled': '已關閉懸停單段翻譯',
    'Input translate enabled': '已開啟輸入框翻譯',
    'Input translate disabled': '已關閉輸入框翻譯',
    'Please enter a valid http:// or https:// Base URL.': '請輸入有效的 http:// 或 https:// Base URL。',
    'Custom endpoint removed.': '已移除自訂端點。',
    'Glossary term added': '已新增至術語表',
    'OpenAI-Compatible / Local LLM': 'OpenAI 相容 · 本機模型',
    'Supports Ollama, LM Studio (no key needed), OpenRouter, Groq & DeepSeek':
      '支援 Ollama、LM Studio（免金鑰）、OpenRouter、Groq 與 DeepSeek',
    'API key (optional — leave blank for local Ollama)':
      'API 金鑰（選填 — 本機 Ollama 可留空）',
    'Replace saved API key (leave blank to keep)...':
      '取代已儲存的 API 金鑰（留空則保留）...',
    'Display name (e.g. Ollama)': '顯示名稱（例：Ollama）',
    'Test & Save': '測試並儲存',
    'Automatic Provider Fallback': '供應商自動備援切換',
    'Automatically fails over to another configured provider on rate limits (429), quota exhaustion, or network errors.':
      '遇到限速 (429)、額度用盡或網路錯誤時，自動切換至已設定的其他供應商。',
    'Custom Glossary': '自訂術語表',
    'Pin exact translations for recurring terms. Leave domain blank to apply globally.':
      '為專有名詞固定目標譯文；網域留空則套用於全部網站。',
    'Source (e.g. hydration)': '原文術語（例：hydration）',
    'Target (e.g. Hydration)': '目標譯文（例：水合）',
    'Domain (optional)': '網域（選填）',
    'Global': '全域',
    'Input Box Translation (Space ×3)': '輸入框即時翻譯（連按 3 次空白鍵）',
    'Tap Space 3 times inside comment boxes, GitHub issues, or email editors to translate your draft in place.':
      '在留言框、GitHub 或郵件編輯器中快速連按 3 次空白鍵，即可原地翻譯為下方語言。',
    'Input Target Language': '輸入框目標語言',
    'Replace API key...': '替換為新的 API 金鑰...',
    'Model': '使用模型',
    'Model saved': '已儲存模型設定',
    'Default Model Tier': '預設模型等級',
    'Preferred speed vs quality balance': '自動選擇時的速度與品質平衡',
    'Tier updated': '已更新模型等級',
    'Target Language': '預設目標語言',
    'Default Layout': '預設顯示方式',
    'Reader Focus (Skip Nav & Footer)': '正文優先模式（略過導覽與頁尾）',
    'Skips navigation bars, sidebars, and footers to cut token spend by 25–40%.':
      '略過導覽列、側邊欄與頁尾，可減少 25%–40% 的 API Token 消耗。',
    'Pronunciation Voice': '發音語音引擎',
    'Uses Gemini 3.8 Flash-Lite TTS when a Gemini key is connected, with automatic browser voice fallback.':
      '連接 Gemini 金鑰時優先使用 AI 語音（3.8 Flash-Lite TTS），未連接時自動切換為瀏覽器免費語音。',
    'AI Auto': 'AI 優先',
    'Browser Free': '瀏覽器免費',
    'Interface Language': '介面語言',
    'Style Preset': '文風預設',
    'Preset updated': '已切換文風預設',
    'Additional Instruction': '額外翻譯指示（選填）',
    'e.g., Keep product names in English and use concise phrasing.':
      '例如：產品名稱保留英文，語句盡量簡潔流暢。',
    'Monthly Cap (USD)': '每月上限 (USD)',
    'Reset Day (1–28)': '每月重設日 (1–28)',
    'Hard Stop at 100%': '達 100% 自動停止',
    'Stops API calls once limit is reached': '超過設定上限後立即停止 API 請求',
    'Provider': '供應商',
    'Requests': '請求數',
    'In / Out': '輸入 / 輸出',
    'Cost': '費用',
    'Local Cache (30-day TTL)': '本機翻譯快取（30 天）',
    'Reset Usage': '重設統計',
    'Clear Cache': '清除快取',
    'Floating Selection Button Everywhere': '在所有網站常駐選取翻譯按鈕',
    'Auto-Translate Domains': '自動翻譯網域',
    'Requests permission strictly for the domains you add.':
      '僅針對你手動新增的網域要求存取權限。',
    'Please enter a valid domain name (e.g. news.ycombinator.com).':
      '請輸入有效的網域名稱（例如 news.ycombinator.com）。',
    'Zero servers or analytics. API keys remain in chrome.storage.local and text goes directly to your chosen official API.':
      '無任何中繼伺服器與分析追蹤。API 金鑰僅保存在 chrome.storage.local，待翻譯文字直連你選擇的官方 API。',

    // Error messages
    'No AI provider is configured yet. Please complete setup first.':
      '尚未設定 AI 供應商，請先完成初始設定。',
    'Invalid API key or insufficient permissions. Please verify you copied the full key.':
      'API 金鑰無效或權限不足，請確認已完整複製且沒有多餘空格。',
    'API credits exhausted or billing not activated yet. Please check your credit claim step.':
      'API 額度不足或帳單尚未啟用，請確認每月額度領取步驟。',
    'Rate limit (429) reached. Please wait a moment and try again.':
      '已達請求頻率限制 (429)，請稍候再試。',
    'Selected model ID is unavailable for this key. Check your model selection in Options.':
      '目前金鑰無法存取所選模型，請在設定中檢查模型選項。',
    'Monthly safety budget cap reached. Translation paused automatically.':
      '已達設定的每月預算上限，翻譯已自動暫停。',
    'Network error. Please check your internet connection.':
      '網路連線失敗，請檢查網路設定。',
    'An unexpected error occurred.': '發生未預期的錯誤。',
  },

  es: {
    // Common & Layout
    'Settings': 'Ajustes',
    'Preferences': 'Preferencias',
    'Saved': 'Guardado',
    'Save': 'Guardar',
    'Add': 'Añadir',
    'Use': 'Usar',
    'Active': 'Activo',
    'Remove': 'Eliminar',
    'Open': 'Abrir',
    'Fast': 'Rápido',
    'Quality': 'Calidad',
    'Bilingual': 'Bilingüe',
    'Replace': 'Reemplazar',
    'Original': 'Original',
    'Translate': 'Traducir',
    'Translating...': 'Traduciendo...',
    'Translating with AI...': 'Traduciendo con IA...',
    'Copy': 'Copiar',
    'Copied ✓': 'Copiado ✓',
    'Cached $0': 'Caché $0',
    'Done': 'Listo',
    'Error': 'Error',
    'Paused': 'En pausa',
    'Retry': 'Reintentar',
    'Close tab': 'Cerrar pestaña',
    'Polish': 'Pulir',
    'Polishing…': 'Puliendo…',
    'Polished': 'Pulido',
    'Refine this paragraph with the Quality model': 'Refinar solo este párrafo con el modelo de Calidad',
    'Listen to original pronunciation': 'Escuchar pronunciación original',
    'Listen': 'Escuchar',
    'Stop': 'Detener',
    'Loading': 'Generando',
    'Playing Gemini AI voice': 'Reproduciendo voz IA de Gemini',
    'Explain': 'Explicar',
    'Hide': 'Ocultar',
    'Context & Nuance': 'Contexto y matices',
    'Explaining...': 'Analizando...',
    'Explaining nuance and expressions...': 'Explicando matices y expresiones...',
    'Connect an AI API key in OwnRead first.': 'Primero conecta una clave API de IA en OwnRead.',
    'Page Summary': 'Resumen de página',
    'Summarizing...': 'Resumiendo...',
    'Distilling key takeaways from this page...': 'Extrayendo los puntos clave de esta página...',
    'Copy summary': 'Copiar resumen',
    'TL;DR': 'Resumen',
    'Translating input...': 'Traduciendo texto...',
    'Input translated': 'Texto traducido',
    'Undo': 'Deshacer',
    'Translated text copied to clipboard. Paste to replace.':
      'Traducción copiada al portapapeles. Pégala para reemplazar.',
    'Not enough readable article text on this page to summarize.':
      'No hay suficiente texto legible en esta página para resumir.',

    // Popup
    'Connect your AI key': 'Conecta tu clave de IA',
    'Connect Google AI Pro, ChatGPT Pro, Claude Max credits, or a free Gemini key.':
      'Conecta créditos de Google AI Pro, ChatGPT Pro, Claude Max o una clave gratuita de Gemini en 1 min.',
    'Open Setup': 'Abrir configuración',
    'Translate Page': 'Traducir página',
    'Restore Original': 'Restaurar original',
    'Cannot translate this page.': 'No se puede traducir esta página.',
    'Language': 'Idioma',
    'Style': 'Estilo',
    'Selection Button': 'Botón al seleccionar',
    'Switch provider': 'Cambiar proveedor',
    'Add another key...': 'Añadir otra clave API...',
    'Always translate site': 'Traducir siempre este sitio',
    'Summarize this page': 'Resumir esta página',
    'Input Translate (Space×3)': 'Traducir al escribir (Espacio×3)',
    'Local · $0': 'Local · $0',
    'Custom API': 'API personalizada',

    // BudgetBar
    'Gemini Free Tier': 'Plan gratuito de Gemini',
    'Monthly Budget': 'Presupuesto mensual',
    'No cap': 'Sin límite',
    'Cap reached · paused': 'Límite alcanzado · en pausa',

    // Onboarding
    'Choose your AI provider': 'Elige tu proveedor de IA',
    'Use the monthly API credits included in your existing plan.':
      'Usa los créditos API mensuales incluidos en tu plan actual sin pagos extra.',
    'AI Pro $10/mo · Ultra · Free tier': 'AI Pro $10/mes · Ultra · Gratis',
    'ChatGPT Pro & Business $100+/mo': 'ChatGPT Pro y Business $100+/mes',
    'Claude Max & Team $100+/mo': 'Claude Max y Team $100+/mes',
    'No paid API credits?': '¿No tienes créditos API de pago?',
    'Start free with Gemini': 'Empezar gratis con Gemini',
    'Providers': 'Proveedores',
    'AI Pro · $10': 'AI Pro · $10',
    'AI Ultra': 'AI Ultra',
    'Free · $0': 'Gratis · $0',
    '1. Claim monthly credits': '1. Reclamar créditos mensuales',
    '2. Create API key': '2. Crear clave API',
    '1. Create free API key': '1. Crear clave API gratuita',
    'Paste API Key': 'Pegar clave API',
    'Cap': 'Límite',
    'Connecting...': 'Conectando...',
    'Connected — Re-verify': 'Conectado — Reverificar',
    'Connect & Save': 'Conectar y guardar',
    'Failed to test API key.': 'No se pudo probar la clave API.',
    'Translation failed.': 'Error en la traducción.',
    'Stored on-device · Direct official API calls': 'Guardado en tu dispositivo · Conexión directa a la API',
    'Translated live via your API': 'Traducción en vivo desde tu API',
    'Click tabs above to preview modes': 'Haz clic arriba para previsualizar los modos',
    'Test with my key': 'Probar con mi clave',

    // Options tabs & fields
    'Translation': 'Traducción',
    'Budget & Cache': 'Presupuesto y caché',
    'Permissions': 'Permisos y auto-traducción',
    'Setup Assistant': 'Asistente inicial',
    'API key removed.': 'Clave API eliminada.',
    'Cache cleared.': 'Caché vaciada.',
    'Usage reset.': 'Uso restablecido.',
    'Selection button enabled': 'Botón flotante activado',
    'Selection button disabled': 'Botón flotante desactivado',
    'Hover translate enabled': 'Traducción por párrafo activada',
    'Hover translate disabled': 'Traducción por párrafo desactivada',
    'Input translate enabled': 'Traducción en campos activada',
    'Input translate disabled': 'Traducción en campos desactivada',
    'Please enter a valid http:// or https:// Base URL.': 'Introduce una Base URL válida con http:// o https://.',
    'Custom endpoint removed.': 'Endpoint personalizado eliminado.',
    'Glossary term added': 'Término añadido al glosario',
    'OpenAI-Compatible / Local LLM': 'Compatible OpenAI / LLM local',
    'Supports Ollama, LM Studio (no key needed), OpenRouter, Groq & DeepSeek':
      'Compatible con Ollama, LM Studio (sin clave), OpenRouter, Groq y DeepSeek',
    'API key (optional — leave blank for local Ollama)':
      'Clave API (opcional — déjalo vacío para Ollama local)',
    'Replace saved API key (leave blank to keep)...':
      'Reemplazar clave guardada (vacío para mantener)...',
    'Display name (e.g. Ollama)': 'Nombre visible (ej. Ollama)',
    'Test & Save': 'Probar y guardar',
    'Automatic Provider Fallback': 'Respaldo automático de proveedor',
    'Automatically fails over to another configured provider on rate limits (429), quota exhaustion, or network errors.':
      'Cambia automáticamente a otro proveedor configurado ante límites (429), falta de saldo o errores de red.',
    'Custom Glossary': 'Glosario personalizado',
    'Pin exact translations for recurring terms. Leave domain blank to apply globally.':
      'Fija traducciones exactas para términos frecuentes. Deja el dominio vacío para aplicarlo en todos los sitios.',
    'Source (e.g. hydration)': 'Original (ej. hydration)',
    'Target (e.g. Hydration)': 'Traducción (ej. hidratación)',
    'Domain (optional)': 'Dominio (opcional)',
    'Global': 'Global',
    'Input Box Translation (Space ×3)': 'Traducción al escribir (Espacio ×3)',
    'Tap Space 3 times inside comment boxes, GitHub issues, or email editors to translate your draft in place.':
      'Pulsa Espacio 3 veces en comentarios, GitHub o correo para traducir tu texto directamente al idioma elegido.',
    'Input Target Language': 'Idioma de destino al escribir',
    'Replace API key...': 'Reemplazar clave API...',
    'Model': 'Modelo',
    'Model saved': 'Modelo guardado',
    'Default Model Tier': 'Nivel de modelo predeterminado',
    'Preferred speed vs quality balance': 'Equilibrio entre velocidad y calidad al elegir automáticamente',
    'Tier updated': 'Nivel actualizado',
    'Target Language': 'Idioma de destino',
    'Default Layout': 'Diseño predeterminado',
    'Reader Focus (Skip Nav & Footer)': 'Modo Lectura (Omitir menús y pie)',
    'Skips navigation bars, sidebars, and footers to cut token spend by 25–40%.':
      'Omite barras de navegación, laterales y pies de página para ahorrar 25–40% en tokens.',
    'Pronunciation Voice': 'Voz de pronunciación',
    'Uses Gemini 3.8 Flash-Lite TTS when a Gemini key is connected, with automatic browser voice fallback.':
      'Usa Gemini 3.8 Flash-Lite TTS si hay una clave de Gemini conectada, con respaldo automático a voz del navegador.',
    'AI Auto': 'IA Auto',
    'Browser Free': 'Navegador',
    'Interface Language': 'Idioma de interfaz',
    'Style Preset': 'Estilo de traducción',
    'Preset updated': 'Estilo actualizado',
    'Additional Instruction': 'Instrucción adicional (opcional)',
    'e.g., Keep product names in English and use concise phrasing.':
      'Ej.: Mantén los nombres de productos en inglés y usa un tono conciso.',
    'Monthly Cap (USD)': 'Límite mensual (USD)',
    'Reset Day (1–28)': 'Día de reinicio (1–28)',
    'Hard Stop at 100%': 'Detener al 100%',
    'Stops API calls once limit is reached': 'Detiene las llamadas a la API al llegar al límite',
    'Provider': 'Proveedor',
    'Requests': 'Solicitudes',
    'In / Out': 'Entrada / Salida',
    'Cost': 'Costo',
    'Local Cache (30-day TTL)': 'Caché local (30 días)',
    'Reset Usage': 'Reiniciar uso',
    'Clear Cache': 'Vaciar caché',
    'Floating Selection Button Everywhere': 'Botón flotante en todos los sitios',
    'Auto-Translate Domains': 'Dominios con auto-traducción',
    'Requests permission strictly for the domains you add.':
      'Solo solicita permiso para los dominios que añadas.',
    'Please enter a valid domain name (e.g. news.ycombinator.com).':
      'Introduce un dominio válido (ej. news.ycombinator.com).',
    'Zero servers or analytics. API keys remain in chrome.storage.local and text goes directly to your chosen official API.':
      'Sin servidores intermedios ni analíticas. Las claves quedan en chrome.storage.local y el texto va directo a tu API oficial.',

    // Error messages
    'No AI provider is configured yet. Please complete setup first.':
      'Aún no hay ningún proveedor de IA configurado. Completa primero la configuración inicial.',
    'Invalid API key or insufficient permissions. Please verify you copied the full key.':
      'Clave API inválida o sin permisos. Verifica que copiaste la clave completa sin espacios.',
    'API credits exhausted or billing not activated yet. Please check your credit claim step.':
      'Créditos agotados o facturación inactiva. Revisa el paso de reclamación de créditos.',
    'Rate limit (429) reached. Please wait a moment and try again.':
      'Límite de velocidad (429) alcanzado. Espera un momento e inténtalo de nuevo.',
    'Selected model ID is unavailable for this key. Check your model selection in Options.':
      'El modelo seleccionado no está disponible para esta clave. Revisa la configuración.',
    'Monthly safety budget cap reached. Translation paused automatically.':
      'Se alcanzó el límite mensual de presupuesto. La traducción se pausó automáticamente.',
    'Network error. Please check your internet connection.':
      'Error de red. Comprueba tu conexión a Internet.',
    'An unexpected error occurred.': 'Ocurrió un error inesperado.',
  },
};

export interface DynamicTemplateMap {
  requestsCount: { n: number };
  requestsShort: { n: number };
  cachedCount: { n: number };
  savedCompact: { usd: string };
  savedDetail: { n: number; usd: string };
  autoModel: { model: string };
  providerSaved: { name: string };
  switchedProvider: { name: string };
  verifiedLatency: { ms: number };
  addedDomain: { domain: string };
  cacheSummary: { count: string; size: string };
  articleCostEstimate: { model: string; cost: string };
  translatingProgress: { done: number; total: number };
  translatedCount: { count: number };
  budgetWarningToast: { pct: number; used: string; limit: string };
  translationErrorToast: { message: string };
  readyWithShortcut: { shortcut: string };
  globalSelectionHint: { shortcut: string };
  hoverTranslateToggle: { key: string };
  hoverTranslateTitle: { key: string };
  hoverTranslateHint: { key: string };
  fallbackProviderToast: { name: string };
}

export function tf<K extends keyof DynamicTemplateMap>(
  lang: UiLanguage,
  key: K,
  p: DynamicTemplateMap[K],
): string {
  switch (key) {
    case 'requestsCount': {
      const { n } = p as DynamicTemplateMap['requestsCount'];
      return ({
        ko: `이번 주기 ${n}회 요청`,
        en: `${n} requests`,
        ja: `今期 ${n}回リクエスト`,
        'zh-CN': `本周期 ${n} 次请求`,
        'zh-TW': `本週期 ${n} 次請求`,
        es: `${n} solicitudes`,
      })[lang];
    }
    case 'requestsShort': {
      const { n } = p as DynamicTemplateMap['requestsShort'];
      return ({
        ko: `${n}회`,
        en: `${n} reqs`,
        ja: `${n}回`,
        'zh-CN': `${n} 次`,
        'zh-TW': `${n} 次`,
        es: `${n} sol.`,
      })[lang];
    }
    case 'cachedCount': {
      const { n } = p as DynamicTemplateMap['cachedCount'];
      return ({
        ko: `캐시 ${n}건`,
        en: `${n} cached`,
        ja: `キャッシュ ${n}件`,
        'zh-CN': `命中缓存 ${n} 条`,
        'zh-TW': `命中快取 ${n} 筆`,
        es: `${n} en caché`,
      })[lang];
    }
    case 'savedCompact': {
      const { usd } = p as DynamicTemplateMap['savedCompact'];
      return ({
        ko: `캐시 ${usd} 절약`,
        en: `Saved ${usd}`,
        ja: `${usd} 節約`,
        'zh-CN': `缓存已省 ${usd}`,
        'zh-TW': `快取已省 ${usd}`,
        es: `Ahorrado ${usd}`,
      })[lang];
    }
    case 'savedDetail': {
      const { n, usd } = p as DynamicTemplateMap['savedDetail'];
      return ({
        ko: `캐시 ${n}회 · ${usd} 절약`,
        en: `${n} cached · saved ${usd}`,
        ja: `キャッシュ ${n}回 · ${usd} 節約`,
        'zh-CN': `缓存 ${n} 次 · 已省 ${usd}`,
        'zh-TW': `快取 ${n} 次 · 已省 ${usd}`,
        es: `${n} en caché · ahorrado ${usd}`,
      })[lang];
    }
    case 'autoModel': {
      const { model } = p as DynamicTemplateMap['autoModel'];
      return ({
        ko: `자동 (${model})`,
        en: `Auto (${model})`,
        ja: `自動 (${model})`,
        'zh-CN': `自动 (${model})`,
        'zh-TW': `自動 (${model})`,
        es: `Auto (${model})`,
      })[lang];
    }
    case 'providerSaved': {
      const { name } = p as DynamicTemplateMap['providerSaved'];
      return ({
        ko: `${name} 저장됨`,
        en: `${name} saved`,
        ja: `${name} を保存しました`,
        'zh-CN': `已保存 ${name}`,
        'zh-TW': `已儲存 ${name}`,
        es: `${name} guardado`,
      })[lang];
    }
    case 'switchedProvider': {
      const { name } = p as DynamicTemplateMap['switchedProvider'];
      return ({
        ko: `${name} 선택됨`,
        en: `Switched to ${name}`,
        ja: `${name} に切り替えました`,
        'zh-CN': `已切换至 ${name}`,
        'zh-TW': `已切換至 ${name}`,
        es: `Cambiado a ${name}`,
      })[lang];
    }
    case 'verifiedLatency': {
      const { ms } = p as DynamicTemplateMap['verifiedLatency'];
      return ({
        ko: `연결 확인 (${ms}ms)`,
        en: `Verified (${ms}ms)`,
        ja: `接続確認済み (${ms}ms)`,
        'zh-CN': `连接正常 (${ms}ms)`,
        'zh-TW': `連線正常 (${ms}ms)`,
        es: `Verificado (${ms}ms)`,
      })[lang];
    }
    case 'addedDomain': {
      const { domain } = p as DynamicTemplateMap['addedDomain'];
      return ({
        ko: `${domain} 추가됨`,
        en: `Added ${domain}`,
        ja: `${domain} を追加しました`,
        'zh-CN': `已添加 ${domain}`,
        'zh-TW': `已新增 ${domain}`,
        es: `${domain} añadido`,
      })[lang];
    }
    case 'cacheSummary': {
      const { count, size } = p as DynamicTemplateMap['cacheSummary'];
      return ({
        ko: `${count}개 문단 · ${size}`,
        en: `${count} entries · ${size}`,
        ja: `${count}件 · ${size}`,
        'zh-CN': `${count} 条缓存 · ${size}`,
        'zh-TW': `${count} 筆快取 · ${size}`,
        es: `${count} entradas · ${size}`,
      })[lang];
    }
    case 'articleCostEstimate': {
      const { model, cost } = p as DynamicTemplateMap['articleCostEstimate'];
      return ({
        ko: `${model} · 기사 1편 약 ${cost}`,
        en: `${model} · ~${cost}/article`,
        ja: `${model} · 1記事 約${cost}`,
        'zh-CN': `${model} · 每篇约 ${cost}`,
        'zh-TW': `${model} · 每篇約 ${cost}`,
        es: `${model} · ~${cost}/artículo`,
      })[lang];
    }
    case 'translatingProgress': {
      const { done, total } = p as DynamicTemplateMap['translatingProgress'];
      return ({
        ko: `번역 중 ${done}/${total}`,
        en: `Translating ${done}/${total}`,
        ja: `翻訳中 ${done}/${total}`,
        'zh-CN': `翻译中 ${done}/${total}`,
        'zh-TW': `翻譯中 ${done}/${total}`,
        es: `Traduciendo ${done}/${total}`,
      })[lang];
    }
    case 'translatedCount': {
      const { count } = p as DynamicTemplateMap['translatedCount'];
      return ({
        ko: `번역 완료 (${count})`,
        en: `Translated (${count})`,
        ja: `翻訳完了 (${count})`,
        'zh-CN': `翻译完成 (${count})`,
        'zh-TW': `翻譯完成 (${count})`,
        es: `Traducido (${count})`,
      })[lang];
    }
    case 'budgetWarningToast': {
      const { pct, used, limit } = p as DynamicTemplateMap['budgetWarningToast'];
      return ({
        ko: `월간 안전 예산의 ${pct}%를 사용했습니다 (${used} / ${limit}).`,
        en: `Reached ${pct}% of your monthly budget (${used} / ${limit}).`,
        ja: `月間予算の${pct}%を使用しました（${used} / ${limit}）。`,
        'zh-CN': `本月预算已使用 ${pct}%（${used} / ${limit}）。`,
        'zh-TW': `本月預算已使用 ${pct}%（${used} / ${limit}）。`,
        es: `Has usado el ${pct}% de tu presupuesto mensual (${used} / ${limit}).`,
      })[lang];
    }
    case 'translationErrorToast': {
      const { message } = p as DynamicTemplateMap['translationErrorToast'];
      return ({
        ko: `번역 오류: ${message}`,
        en: `Translation error: ${message}`,
        ja: `翻訳エラー: ${message}`,
        'zh-CN': `翻译出错：${message}`,
        'zh-TW': `翻譯錯誤：${message}`,
        es: `Error de traducción: ${message}`,
      })[lang];
    }
    case 'readyWithShortcut': {
      const { shortcut } = p as DynamicTemplateMap['readyWithShortcut'];
      return ({
        ko: `준비되었습니다 (단축키 ${shortcut})`,
        en: `Ready to use (${shortcut})`,
        ja: `準備完了（ショートカット ${shortcut}）`,
        'zh-CN': `已就绪（快捷键 ${shortcut}）`,
        'zh-TW': `已就緒（快捷鍵 ${shortcut}）`,
        es: `Listo para usar (${shortcut})`,
      })[lang];
    }
    case 'globalSelectionHint': {
      const { shortcut } = p as DynamicTemplateMap['globalSelectionHint'];
      return ({
        ko: `꺼둬도 우클릭 번역과 ${shortcut} 페이지 번역은 작동합니다.`,
        en: `Right-click and ${shortcut} still work when disabled.`,
        ja: `オフでも右クリック翻訳と ${shortcut} ページ翻訳は利用できます。`,
        'zh-CN': `关闭后仍可使用右键翻译与 ${shortcut} 整页翻译。`,
        'zh-TW': `關閉後仍可使用右鍵翻譯與 ${shortcut} 整頁翻譯。`,
        es: `El clic derecho y ${shortcut} siguen funcionando aunque esté desactivado.`,
      })[lang];
    }
    case 'hoverTranslateToggle': {
      const { key } = p as DynamicTemplateMap['hoverTranslateToggle'];
      return ({
        ko: `호버 문단 번역 (${key})`,
        en: `Hover Paragraph (${key})`,
        ja: `ホバー段落翻訳 (${key})`,
        'zh-CN': `悬停单段翻译 (${key})`,
        'zh-TW': `懸停單段翻譯 (${key})`,
        es: `Traducir párrafo (${key})`,
      })[lang];
    }
    case 'hoverTranslateTitle': {
      const { key } = p as DynamicTemplateMap['hoverTranslateTitle'];
      return ({
        ko: `호버 1문단 번역 (${key} 키 탭)`,
        en: `Hover Single-Paragraph Translate (Tap ${key})`,
        ja: `ホバー1段落翻訳（${key} キーをタップ）`,
        'zh-CN': `悬停单段翻译（轻按 ${key} 键）`,
        'zh-TW': `懸停單段翻譯（輕按 ${key} 鍵）`,
        es: `Traducir párrafo al señalar (pulsa ${key})`,
      })[lang];
    }
    case 'hoverTranslateHint': {
      const { key } = p as DynamicTemplateMap['hoverTranslateHint'];
      return ({
        ko: `원하는 문단에 마우스를 올리고 ${key} 키를 가볍게 누르면 해당 문단만 번역·복원합니다.`,
        en: `Hover any paragraph and tap ${key} to translate or restore just that block without translating the whole page.`,
        ja: `段落にカーソルを合わせて ${key} キーを軽く押すと、その段落だけ翻訳・復元します。`,
        'zh-CN': `将鼠标悬停在任意段落上并轻按 ${key} 键，即可仅翻译或还原该段落，省去整页 Token 消耗。`,
        'zh-TW': `將游標停在任意段落上並輕按 ${key} 鍵，即可僅翻譯或還原該段落，大幅節省整頁 Token。`,
        es: `Señala cualquier párrafo y pulsa ${key} para traducir o restaurar solo ese bloque sin traducir toda la página.`,
      })[lang];
    }
    case 'fallbackProviderToast': {
      const { name } = p as DynamicTemplateMap['fallbackProviderToast'];
      return ({
        ko: `오류가 발생해 예비 제공사(${name})로 자동 전환했습니다.`,
        en: `Automatically switched to fallback provider (${name}).`,
        ja: `エラーが発生したため予備プロバイダー（${name}）へ自動切替しました。`,
        'zh-CN': `遇到请求异常，已自动切换至备用提供商（${name}）。`,
        'zh-TW': `遇到請求異常，已自動切換至備援供應商（${name}）。`,
        es: `Cambiado automáticamente al proveedor de respaldo (${name}).`,
      })[lang];
    }
  }
}
