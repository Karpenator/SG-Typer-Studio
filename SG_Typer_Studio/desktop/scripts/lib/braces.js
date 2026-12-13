// Where a braced literal ends. The naive "count the braces" walk trips over the braces inside
// strings and template strings — code that reads as a brace is text — and then reports an object
// truncated at the first method that mentions one. This walk knows what is text: quoted and
// template strings with ${…} inside them, and comments.

const braceEnd = (source, from) => {
  const stack = [];
  let depth = 0;
  let state = "code";
  for (let i = source.indexOf("{", from); i < source.length; i++) {
    const c = source[i];
    const next = source[i + 1];
    if (state === "code") {
      if (c === '"') state = "dq";
      else if (c === "'") state = "sq";
      else if (c === "`") state = "tpl";
      else if (c === "/" && next === "/") {
        state = "line";
        i++;
      } else if (c === "/" && next === "*") {
        state = "block";
        i++;
      } else if (c === "{") depth++;
      else if (c === "}") {
        if (stack.length && stack[stack.length - 1] === "tpl") {
          stack.pop();
          state = "tpl";
        } else {
          depth--;
          if (!depth) return i;
        }
      }
    } else if (state === "sq" || state === "dq") {
      if (c === "\\") i++;
      else if (c === (state === "sq" ? "'" : '"')) state = "code";
    } else if (state === "tpl") {
      if (c === "\\") i++;
      else if (c === "`") state = "code";
      else if (c === "$" && next === "{") {
        stack.push("tpl");
        state = "code";
        i++;
      }
    } else if (state === "line") {
      if (c === "\n") state = "code";
    } else if (state === "block") {
      if (c === "*" && next === "/") {
        state = "code";
        i++;
      }
    }
  }
  return -1;
};

module.exports = { braceEnd };
