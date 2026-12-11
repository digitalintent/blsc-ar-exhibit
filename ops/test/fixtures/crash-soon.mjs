// A fake component for the supervisor tests: says hello, then crashes after 100 ms.
console.log("fake crasher says hello");
console.error("fake crasher about to fail");
setTimeout(() => process.exit(1), 100);
