/**
 * OwnRead boundary ESLint plugin (inspired by Genfit's explainable custom lint layer).
 *
 * Rules:
 *   1. ownread/no-hardcoded-color: prevents light-only hex/rgba/Tailwind palette colors in
 *      extension UI so OS dark mode never regresses.
 *   2. ownread/no-csp-unsafe-media: prevents `new Audio(...)` in content scripts/overlays where
 *      strict-CSP sites (Reddit, GitHub, X) block `media-src`.
 */

const HARDCODED_COLOR_RE =
  /(?:^|[\s(,`'"])(?:(?:bg|text|border|ring|divide|fill|stroke)-\[#(?:[0-9a-f]{3,8})\]|#[0-9a-f]{3,8}\b|(?:bg|border|divide)-black\/(?:\[?0\.|\d+)|(?:bg|text|border|divide|ring)-(?:gray|slate|zinc|neutral|stone)-\d{2,3}\b|\brgba?\(\s*(?:0\s*,\s*0\s*,\s*0|255\s*,\s*255\s*,\s*255))/i;

const noHardcodedColor = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow hardcoded light-only color literals in extension UI surfaces',
    },
    schema: [],
    messages: {
      hardcoded:
        'Hardcoded color "{{value}}" breaks OS dark mode — use semantic tokens from src/ui/styles/base.css (bg-canvas, bg-surface, bg-grouped, bg-well, border-line, divide-line, text-label).',
    },
  },
  create(context) {
    const checkText = (node, raw) => {
      const match = HARDCODED_COLOR_RE.exec(raw);
      if (match) {
        context.report({
          node,
          messageId: 'hardcoded',
          data: { value: match[0].trim() },
        });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          checkText(node, node.value);
        }
      },
      TemplateElement(node) {
        if (typeof node.value?.raw === 'string') {
          checkText(node, node.value.raw);
        }
      },
    };
  },
};

const noCspUnsafeMedia = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow `new Audio(...)` in content scripts where strict CSP blocks media-src',
    },
    schema: [],
    messages: {
      unsafeAudio:
        '`new Audio(...)` is blocked by strict-CSP `media-src` on Reddit/GitHub/X — use Web Audio API (`AudioContext.decodeAudioData`) instead.',
    },
  },
  create(context) {
    return {
      NewExpression(node) {
        const callee = node.callee;
        const isAudioIdent = callee.type === 'Identifier' && callee.name === 'Audio';
        const isWindowAudio =
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.property.type === 'Identifier' &&
          callee.property.name === 'Audio';
        if (isAudioIdent || isWindowAudio) {
          context.report({ node, messageId: 'unsafeAudio' });
        }
      },
    };
  },
};

export default {
  rules: {
    'no-hardcoded-color': noHardcodedColor,
    'no-csp-unsafe-media': noCspUnsafeMedia,
  },
};
