/**
 * explorer.test.ts
 * Unit + integration tests for OpenAPI spec parsing and endpoint extraction.
 * Written in RED phase (TDD) — tests run before implementation exists.
 */

import { describe, test, expect } from "bun:test";
import { parseOpenApiSpec, extractEndpoints, resolveRef } from "./explorer.js";

// ============================================================
// Sample OpenAPI 3.x spec fixtures
// ============================================================

const PETSTORE_SPEC = {
  openapi: "3.0.0",
  info: { title: "Petstore", version: "1.0.0", description: "Sample pet store" },
  paths: {
    "/pets": {
      get: {
        operationId: "listPets",
        summary: "List all pets",
        parameters: [
          { name: "limit", in: "query", required: false, schema: { type: "integer" } },
        ],
        responses: {
          "200": { description: "A list of pets" },
        },
      },
      post: {
        operationId: "createPet",
        summary: "Create a pet",
        requestBody: {
          content: {
            "application/json": { schema: { type: "object" } },
          },
        },
        responses: {
          "201": { description: "Pet created" },
        },
      },
    },
    "/pets/{petId}": {
      get: {
        operationId: "showPetById",
        summary: "Get a pet by ID",
        parameters: [
          { name: "petId", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "The pet" },
        },
      },
    },
  },
};

const PETSTORE_JSON = JSON.stringify(PETSTORE_SPEC);

const PETSTORE_YAML = `
openapi: "3.0.0"
info:
  title: Petstore YAML
  version: "1.0.0"
paths:
  /pets:
    get:
      operationId: listPets
      summary: List all pets
      responses:
        "200":
          description: A list of pets
`.trim();

// ============================================================
// parseOpenApiSpec tests
// ============================================================

describe("parseOpenApiSpec", () => {
  test("parses JSON string input", async () => {
    const result = await parseOpenApiSpec({ raw: PETSTORE_JSON });
    expect(result.info.title).toBe("Petstore");
    expect(result.info.version).toBe("1.0.0");
    expect(result.endpoints).toBeInstanceOf(Array);
    expect(result.endpoints.length).toBeGreaterThan(0);
    expect(result.rawSpec).toBeDefined();
  });

  test("parses YAML string input", async () => {
    const result = await parseOpenApiSpec({ raw: PETSTORE_YAML });
    expect(result.info.title).toBe("Petstore YAML");
    expect(result.endpoints).toBeInstanceOf(Array);
    expect(result.endpoints.length).toBeGreaterThan(0);
  });

  test("throws when neither url nor raw is provided", async () => {
    await expect(parseOpenApiSpec({})).rejects.toThrow();
  });

  test("throws on malformed spec (missing paths)", async () => {
    const bad = JSON.stringify({ openapi: "3.0.0", info: { title: "Bad", version: "1.0.0" } });
    await expect(parseOpenApiSpec({ raw: bad })).rejects.toThrow();
  });

  test("throws on malformed spec (missing info)", async () => {
    const bad = JSON.stringify({ openapi: "3.0.0", paths: {} });
    await expect(parseOpenApiSpec({ raw: bad })).rejects.toThrow();
  });

  test("throws on completely invalid input (not a spec)", async () => {
    await expect(parseOpenApiSpec({ raw: "this is not json or yaml" })).rejects.toThrow();
  });

  test("parsed result has rawSpec field", async () => {
    const result = await parseOpenApiSpec({ raw: PETSTORE_JSON });
    expect(result.rawSpec).toBeDefined();
    expect(typeof result.rawSpec).toBe("object");
  });
});

// ============================================================
// extractEndpoints tests
// ============================================================

describe("extractEndpoints", () => {
  test("returns array of EndpointEntry objects", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    expect(endpoints).toBeInstanceOf(Array);
    expect(endpoints.length).toBe(3); // GET /pets, POST /pets, GET /pets/{petId}
  });

  test("each endpoint has required fields", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    for (const ep of endpoints) {
      expect(ep).toHaveProperty("path");
      expect(ep).toHaveProperty("method");
      expect(ep).toHaveProperty("parameters");
      expect(ep).toHaveProperty("responses");
    }
  });

  test("extracts operationId when present", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    const listPets = endpoints.find((e) => e.path === "/pets" && e.method === "get");
    expect(listPets?.operationId).toBe("listPets");
  });

  test("extracts summary", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    const listPets = endpoints.find((e) => e.path === "/pets" && e.method === "get");
    expect(listPets?.summary).toBe("List all pets");
  });

  test("extracts parameters", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    const listPets = endpoints.find((e) => e.path === "/pets" && e.method === "get");
    expect(listPets?.parameters).toHaveLength(1);
    expect(listPets?.parameters?.[0].name).toBe("limit");
  });

  test("extracts requestBody when present", () => {
    const endpoints = extractEndpoints(PETSTORE_SPEC);
    const createPet = endpoints.find((e) => e.path === "/pets" && e.method === "post");
    expect(createPet?.requestBody).toBeDefined();
  });

  test("handles spec with no paths (returns empty array)", () => {
    const emptySpec = {
      openapi: "3.0.0",
      info: { title: "Empty", version: "1.0.0" },
      paths: {},
    };
    const endpoints = extractEndpoints(emptySpec);
    expect(endpoints).toHaveLength(0);
  });

  test("handles spec where paths is missing", () => {
    const noPathsSpec = {
      openapi: "3.0.0",
      info: { title: "No Paths", version: "1.0.0" },
    };
    const endpoints = extractEndpoints(noPathsSpec as any);
    expect(endpoints).toHaveLength(0);
  });

  test("resolves $ref in parameters", () => {
    const specWithRef = {
      openapi: "3.0.0",
      info: { title: "RefTest", version: "1.0.0" },
      components: {
        parameters: {
          LimitParam: {
            name: "limit",
            in: "query",
            schema: { type: "integer" },
          },
        },
      },
      paths: {
        "/items": {
          get: {
            summary: "List items",
            parameters: [{ $ref: "#/components/parameters/LimitParam" }],
            responses: { "200": { description: "OK" } },
          },
        },
      },
    };
    const endpoints = extractEndpoints(specWithRef);
    expect(endpoints).toHaveLength(1);
    const params = endpoints[0].parameters;
    expect(params).toHaveLength(1);
    expect(params?.[0].name).toBe("limit");
  });

  test("only extracts HTTP methods (not other path properties)", () => {
    const spec = {
      openapi: "3.0.0",
      info: { title: "Test", version: "1.0.0" },
      paths: {
        "/test": {
          get: { summary: "GET test", responses: { "200": { description: "OK" } } },
          summary: "Path-level summary",
          parameters: [],
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    expect(endpoints).toHaveLength(1);
    expect(endpoints[0].method).toBe("get");
  });
});

// ============================================================
// resolveRef tests
// ============================================================

describe("resolveRef", () => {
  const spec = {
    components: {
      schemas: {
        Pet: { type: "object", properties: { name: { type: "string" } } },
      },
      parameters: {
        LimitParam: { name: "limit", in: "query" },
      },
    },
  };

  test("resolves a simple $ref string", () => {
    const result = resolveRef(spec, "#/components/schemas/Pet");
    expect(result).toEqual(spec.components.schemas.Pet);
  });

  test("resolves nested $ref", () => {
    const result = resolveRef(spec, "#/components/parameters/LimitParam");
    expect(result).toEqual(spec.components.parameters.LimitParam);
  });

  test("returns undefined for missing ref", () => {
    const result = resolveRef(spec, "#/components/schemas/NotFound");
    expect(result).toBeUndefined();
  });

  test("handles ref without leading #/", () => {
    const result = resolveRef(spec, "#/components/schemas/Pet");
    expect(result).toBeDefined();
  });
});
