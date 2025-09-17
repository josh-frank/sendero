import { configureStore } from "@reduxjs/toolkit";
import artboardReducer from "./artboardSlice";
import shapesReducer from "./shapesSlice";
import modeReducer from "./modeSlice";

const store = configureStore({
    reducer: {
        artboard: artboardReducer,
        shapes: shapesReducer,
        editMode: modeReducer
    }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
