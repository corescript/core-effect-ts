## Writing Effect services

Effect services are the most common way to structure Effect code. Prefer using services to encapsulate behaviour over other approaches, as it ensures that your code is modular, testable, and maintainable.

Define a service as a value: an interface describes what the service does, and `Context.Service<Shape>("id")` creates the key, under the same name. A `Layer` provides an implementation; a program that yields the key requires the service until a layer is provided.
