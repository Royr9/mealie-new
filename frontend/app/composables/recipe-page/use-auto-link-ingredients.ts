import type { RecipeIngredient, RecipeStep } from "~/lib/api/types/recipe";

// Words that describe an ingredient rather than name it, so they never match a step on their own
const DESCRIPTORS = new Set([
  "black", "white", "red", "green", "yellow", "sweet", "sour", "hot", "cold", "warm",
  "fresh", "dried", "ground", "smoked", "whole", "large", "small", "medium", "extra", "virgin", "sea",
  "diced", "chopped", "sliced", "minced", "grated", "crushed", "shredded", "toasted", "roasted",
  "canned", "cooked", "raw", "frozen", "firm", "soft", "plain", "light", "dark",
  "powder", "paste", "sauce", "mixture", "and", "the", "for", "with", "without",
]);

// Hyphenated words stay whole, so "chickpea-tofu mixture" doesn't count as adding chickpeas and tofu again
function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
}

function isSameWord(textWord: string, nameWord: string): boolean {
  if (textWord === nameWord
    || textWord === `${nameWord}s` || textWord === `${nameWord}es`
    || nameWord === `${textWord}s` || nameWord === `${textWord}es`) {
    return true;
  }

  // Hebrew attaches "the", "and", "to" etc. to the start of the word
  return /^[והבלמש]{1,2}\p{Script=Hebrew}{2,}$/u.test(textWord) && textWord.endsWith(nameWord);
}

function ingredientNames(ingredient: RecipeIngredient): string[][] {
  const food = ingredient.food;
  const names = food
    ? [food.name, food.pluralName, ...("aliases" in food ? food.aliases ?? [] : []).map(alias => alias.name)]
    // unparsed ingredients only have a note, such as "onions, finely chopped"
    : [ingredient.referencedRecipe?.name ?? ingredient.note?.replace(/\(.*?\)/g, "").split(",")[0]];

  return names
    .map(name => tokenize(name ?? "").filter(word => !/\d/.test(word)))
    .filter(words => words.length > 0);
}

/**
 * Returns the steps with each one linked to the ingredients its text mentions.
 * Meant for display only: recipes with links of their own are returned untouched.
 */
export function autoLinkIngredients(steps: RecipeStep[], ingredients: RecipeIngredient[]): RecipeStep[] {
  if (steps.some(step => step.ingredientReferences?.length)) {
    return steps;
  }

  const candidates = ingredients
    .filter(ingredient => ingredient.referenceId)
    .map(ingredient => ({ id: ingredient.referenceId!, names: ingredientNames(ingredient) }));

  // how many ingredients use each word, to know whether a word alone identifies one
  const wordUses = new Map<string, number>();
  candidates.forEach(({ names }) => {
    new Set(names.flat()).forEach(word => wordUses.set(word, (wordUses.get(word) ?? 0) + 1));
  });

  // longest names first, so "lemon juice" claims its words before "lemon" can
  const phrases = candidates
    .flatMap(({ id, names }) => names.map(words => ({ id, words })))
    .sort((a, b) => b.words.length - a.words.length);

  return steps.map((step) => {
    const text = tokenize(step.text ?? "");
    const claimed = new Set<number>();
    const matched = new Set<string>();

    // full names
    phrases.forEach(({ id, words }) => {
      for (let start = 0; start + words.length <= text.length; start++) {
        const positions = words.map((_, i) => start + i);
        if (positions.every((pos, i) => !claimed.has(pos) && isSameWord(text[pos]!, words[i]!))) {
          positions.forEach(pos => claimed.add(pos));
          matched.add(id);
        }
      }
    });

    // shortened names, such as "paprika" for "smoked paprika"
    phrases.forEach(({ id, words }) => {
      if (words.length < 2) {
        return;
      }

      const keyWords = [words[0]!, words[words.length - 1]!]
        .filter(word => word.length > 2 && !DESCRIPTORS.has(word) && wordUses.get(word) === 1);
      if (text.some((textWord, pos) => !claimed.has(pos) && keyWords.some(word => isSameWord(textWord, word)))) {
        matched.add(id);
      }
    });

    return {
      ...step,
      // keep the order of the ingredient list
      ingredientReferences: candidates.filter(c => matched.has(c.id)).map(c => ({ referenceId: c.id })),
    };
  });
}
