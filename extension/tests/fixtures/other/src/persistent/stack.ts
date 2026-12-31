export class Stack<T> {
  public readonly contents: T;

  public constructor(contents: T) {
    this.contents = contents;
  }
}
