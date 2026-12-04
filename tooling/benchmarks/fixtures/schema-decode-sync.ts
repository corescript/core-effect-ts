// expect: {"name":"Ada","age":36,"address":{"street":"12 St James's Square","city":"London"},"tags":["math"]}
import { Schema } from "effect";

import { Person } from "./shared/person.ts";

const decodePerson = Schema.decodeUnknownSync(Person);

const person = decodePerson({
    name: "Ada",
    age: 36,
    address: { street: "12 St James's Square", city: "London" },
    tags: ["math"],
    unknownKey: true,
});

console.log(JSON.stringify(person));
