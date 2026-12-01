// expect: true false
import { Schema } from "effect";

import { Person } from "./shared/person.ts";

const isPerson = Schema.is(Person);

const ada = {
    name: "Ada",
    age: 36,
    address: { street: "12 St James's Square", city: "London" },
    tags: ["math"],
};

console.log(isPerson(ada), isPerson({ ...ada, age: "36" }));
