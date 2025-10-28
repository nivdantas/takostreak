const Main = () => {
  return (
    <main className="mt-20 grid grid-cols-5 px-50">
      <h1 className="text-tako-800 text-7xl  col-span-3 font-semibold leading-36 max-w-[11ch]">
        Build Takoish Streaks
      </h1>
      <div className="bg-white col-span-2 size-[517px] shadow-2xs"></div>
      <h2 className="text-tako-800 text-6xl col-span-5 font-medium text-center mt-20">
        Streaks thought for you.
      </h2>
      <h3 className="text-neutral-600 text-4xl col-span-5 text-center mt-10 leading-20">
        Track any streaks, anytime, achieve all your goals with a habit tracker
        that was thought for you.
      </h3>
      <div className="col-span-5 bg-white rounded-2xl h-130 mt-10 mb-25 flex relative">
        <div className="flex gap-2 absolute">
          <img
            src="/close.svg"
            alt="Close Button"
            className="size-4 mt-3 ml-3"
          ></img>
          <img
            src="/maximize.svg"
            alt="Maximize Button"
            className="size-4 mt-3"
          ></img>
          <img
            src="/minimize.svg"
            alt="Minimize Button"
            className="size-4 mt-3"
          ></img>
        </div>
        <div className="w-2xl h-28 bg-tako-100 rounded-2xl self-center m-auto flex items-center justify-center">
          <p className="text-tako-800 text-4xl text-center px-6 py-3">
            🐙 1 streak towards your dreams
          </p>
        </div>
      </div>
    </main>
  );
};
export default Main;
