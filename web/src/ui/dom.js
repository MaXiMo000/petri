// Small DOM helpers shared by the UI modules.

export const el = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

// Writes text only when it changed, so live labels do not churn the DOM every tick.
export const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
