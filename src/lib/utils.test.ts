import { afterEach, describe, it, expect } from "vitest";

import { cn, readStored, writeStored } from "./utils";

describe("cn", () => {
  it("merges simple class names", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("handles conditional classes via clsx", () => {
    const isHidden = false;
    expect(cn("base", isHidden && "hidden", "visible")).toBe("base visible");
  });

  it("resolves Tailwind conflicts (last wins)", () => {
    expect(cn("p-4", "p-2")).toBe("p-2");
  });

  it("handles undefined and null values", () => {
    expect(cn("base", undefined, null, "extra")).toBe("base extra");
  });

  it("handles empty arguments", () => {
    expect(cn()).toBe("");
  });

  it("handles array inputs", () => {
    expect(cn(["foo", "bar"])).toBe("foo bar");
  });

  it("merges complex Tailwind classes correctly", () => {
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
    expect(cn("bg-red-500", "text-blue-500")).toBe("bg-red-500 text-blue-500");
  });

  it("handles object inputs via clsx", () => {
    expect(cn({ hidden: true, flex: false })).toBe("hidden");
  });
});

describe("readStored / writeStored", () => {
  const original = Object.getOwnPropertyDescriptor(window, "localStorage");

  afterEach(() => {
    if (original) Object.defineProperty(window, "localStorage", original);
  });

  function installLocalStorage(store = new Map<string, string>()) {
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
    return store;
  }

  function installThrowingLocalStorage() {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem: blocked, setItem: blocked },
    });
  }

  it("round-trips a value", () => {
    installLocalStorage();
    writeStored("k", "v");
    expect(readStored("k")).toBe("v");
  });

  it("returns null for a missing key", () => {
    installLocalStorage();
    expect(readStored("missing")).toBeNull();
  });

  it("returns null when storage throws on read", () => {
    installThrowingLocalStorage();
    expect(readStored("k")).toBeNull();
  });

  it("swallows a write that throws", () => {
    installThrowingLocalStorage();
    expect(() => writeStored("k", "v")).not.toThrow();
  });
});
