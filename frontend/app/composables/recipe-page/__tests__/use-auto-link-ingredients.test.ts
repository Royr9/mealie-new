import { describe, expect, test } from "vitest";
import { autoLinkIngredients } from "../use-auto-link-ingredients";
import type { RecipeIngredient, RecipeStep } from "~/lib/api/types/recipe";

function food(name: string, pluralName: string | null = null): RecipeIngredient {
  return { referenceId: name, food: { id: name, name, pluralName } };
}

function linked(text: string, ingredients: RecipeIngredient[]) {
  const [step] = autoLinkIngredients([{ text }], ingredients);
  return step!.ingredientReferences!.map(ref => ref.referenceId);
}

describe("autoLinkIngredients", () => {
  const ingredients = [
    food("garlic oil"),
    food("smoked paprika"),
    food("black pepper"),
    food("cayenne pepper"),
    food("chickpea", "chickpeas"),
    food("tofu"),
    food("diced tomato"),
    food("cucumber"),
  ];

  test("matches full names, shortened names and plurals", () => {
    const text = "Heat the olive oil. Add paprika, black pepper, cayenne, chickpeas, and tofu.";

    expect(linked(text, ingredients)).toEqual(
      ["garlic oil", "smoked paprika", "black pepper", "cayenne pepper", "chickpea", "tofu"],
    );
  });

  test("ignores descriptive words and ambiguous shortened names", () => {
    expect(linked("Season with pepper and garnish with diced cucumber.", ingredients)).toEqual(["cucumber"]);
  });

  test("ignores hyphenated mentions of an earlier mixture", () => {
    expect(linked("Top with the chickpea-tofu mixture.", ingredients)).toEqual([]);
  });

  test("prefers the longer name", () => {
    expect(linked("Drizzle with lemon juice.", [food("lemon"), food("lemon juice")])).toEqual(["lemon juice"]);
  });

  test("matches unparsed ingredients by their note", () => {
    expect(linked("Fry the onions.", [{ referenceId: "a", note: "Onion, finely chopped" }])).toEqual(["a"]);
  });

  test("matches Hebrew words with prefixes", () => {
    expect(linked("מוסיפים את הטחינה", [food("טחינה")])).toEqual(["טחינה"]);
  });

  test("leaves recipes with manual links untouched", () => {
    const steps: RecipeStep[] = [
      { text: "Add the tofu", ingredientReferences: [] },
      { text: "Serve", ingredientReferences: [{ referenceId: "tofu" }] },
    ];

    expect(autoLinkIngredients(steps, ingredients)).toBe(steps);
  });
});
