import { describe, expect, it } from "vite-plus/test";
import {
  absolutePathCheck,
  absoluteUriCheck,
  cliNameCheck,
  combineValidators,
  envVariableNameCheck,
  httpHeaderNameCheck,
  integerCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
} from "./validation";

describe("shared field validation", () => {
  it("keeps optional blanks neutral and reports the wrapped error", () => {
    const optionalPort = validateWith(portCheck, { optional: true });
    expect(optionalPort("").state).toBe("neutral");
    expect(optionalPort("8080")).toEqual({ state: "valid" });
    expect(optionalPort("70000").state).toBe("invalid");
    expect(optionalPort("70000").message).toBeTruthy();
  });

  it("reports required and list-format rules with actionable messages", () => {
    expect(requiredValue("").state).toBe("invalid");
    expect(requiredValue("web").state).toBe("valid");
    expect(portCheck("0")).not.toBeNull();
    expect(portCheck("65535")).toBeNull();
    expect(integerCheck("12.5")).not.toBeNull();
    expect(envVariableNameCheck("API_KEY")).toBeNull();
    expect(envVariableNameCheck("API-KEY")).not.toBeNull();
    expect(httpHeaderNameCheck("Sentry-Bearer")).toBeNull();
    expect(httpHeaderNameCheck("Bad Header")).not.toBeNull();
  });

  it("accepts provider URL and URI spellings", () => {
    expect(urlCheck("https://mcp.example.com/mcp")).toBeNull();
    expect(urlCheck("ftp://example.com")).not.toBeNull();
    expect(urlCheck("https://user:pass@example.com")).not.toBeNull();
    expect(absoluteUriCheck("https://api.example.com/")).toBeNull();
    expect(absoluteUriCheck("api.example.com")).not.toBeNull();
    expect(absoluteUriCheck("https://api.example.com/#frag")).not.toBeNull();
  });

  it("handles host paths, CLI names, and ordered rule combinations", () => {
    expect(absolutePathCheck("/home/user/app")).toBeNull();
    expect(absolutePathCheck("C:\\Users\\app")).toBeNull();
    expect(absolutePathCheck("./relative")).not.toBeNull();
    expect(cliNameCheck("web-app")).toBeNull();
    expect(cliNameCheck("web app")).not.toBeNull();
    const combined = combineValidators(requiredValue, validateWith(cliNameCheck));
    expect(combined("web-app")).toEqual({ state: "valid" });
    expect(combined("").state).toBe("invalid");
    expect(combined("web app").message).toMatch(/letters/i);
  });
});
