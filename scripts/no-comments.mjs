const ALLOWED = /^\s*(shortcut:|ponytail:)/;
const DIRECTIVE = /^[\s/]*(@ts-|oxlint-|eslint-|<reference|@__PURE__)/;

export default {
  meta: { name: 'reprepgo' },
  rules: {
    'no-comments': {
      meta: {
        messages: {
          comment:
            'No comments: make the code say it. Only a `shortcut: <the limit>, <when to upgrade>` may stay.',
        },
      },
      create(context) {
        const comments = context.sourceCode.getAllComments();
        let previous = null;
        for (const comment of comments) {
          const text = comment.type === 'Block' ? comment.value.replace(/^\*/, '') : comment.value;
          const continues =
            previous !== null &&
            comment.type === 'Line' &&
            previous.type === 'Line' &&
            comment.loc.start.line === previous.loc.end.line + 1;
          const allowed = ALLOWED.test(text) || DIRECTIVE.test(text) || continues;
          if (!allowed) context.report({ loc: comment.loc, messageId: 'comment' });
          previous = allowed && !DIRECTIVE.test(text) ? comment : null;
        }
        return {};
      },
    },
  },
};
