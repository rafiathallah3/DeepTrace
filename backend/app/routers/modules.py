from fastapi import APIRouter

from app.schemas import StarterModuleOut

router = APIRouter(prefix="/api/modules", tags=["modules"])

DEFAULT_MODULES: list[StarterModuleOut] = [
    StarterModuleOut(
        id="factorial-loop",
        title="Factorial with For Loop",
        topic="Loops",
        difficulty="intro",
        source_code="""program FactorialLoop
dictionary
    n, i : integer
algorithm
    {{ Compute 5! iteratively }}
    n <- 1
    for i = 1 to 5 do
        n <- n * i
    endfor
    print n
endprogram""",
    ),
    StarterModuleOut(
        id="linked-list-insert",
        title="Singly Linked List Pointer Trace",
        topic="Pointers & Linked Lists",
        difficulty="intermediate",
        source_code="""program LinkedListIntro
dictionary
    head, nodeA, nodeB : pointer
algorithm
    {{ Allocate two linked-list nodes }}
    allocate(nodeA)
    allocate(nodeB)
    nodeA^.info <- 10
    nodeB^.info <- 20
    nodeA^.next <- nodeB
    nodeB^.next <- NIL
    head <- nodeA
    print head^.info
endprogram""",
    ),
]


@router.get("", response_model=list[StarterModuleOut])
async def list_modules() -> list[StarterModuleOut]:
    return DEFAULT_MODULES
