// expect: {"name":"Ada","age":36,"address":{"street":"12 St James's Square","city":"London"},"tags":["math"]}
// The codecs the target's own SchemaAOTCompiler generated from ./shared/person.ts; the fixture
// imports nothing else.
import { decodePerson } from "./shared/person.codec.js";

const person = decodePerson({
    name: "Ada",
    age: 36,
    address: { street: "12 St James's Square", city: "London" },
    tags: ["math"],
    unknownKey: true,
});

console.log(JSON.stringify(person));
