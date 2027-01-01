// Fictional CV, made for testing.
#set document(title: "Curriculum vitae — Alexis Dummett", date: none)
#set page(paper: "a4", margin: (x: 30mm, y: 25mm), numbering: none,
  footer: align(center, text(8pt)[Alexis Dummett — Fictional CV, made for testing — #context counter(page).display()]))
#set text(font: "New Computer Modern", size: 10.5pt, lang: "en")
#set par(justify: true, leading: 0.55em)
#show heading.where(level: 2): it => block(above: 16pt, below: 9pt)[
  #text(12pt)[#it.body] #v(-8pt) #line(length: 100%, stroke: 0.4pt)]
#let row(when, body) = grid(columns: (27mm, 1fr), gutter: 5pt, [#when], body)

#align(center)[
  #text(18pt)[Alexis Dummett, PhD] \
  Data scientist \
  alexis.dummett\@example.org #sym.dot.c +1 (212) 555-0119 #sym.dot.c 7 Fabricated Court, Mockville \
  #link("https://github.com/adummett-sample")[github.com/adummett-sample]
]

== Research interests and profile
Applied statistics and machine learning for messy, observational data. After a doctorate and a
postdoctoral year I moved to industry, where I have spent four years putting models into production
and, just as often, explaining why a model is not needed.

== Appointments
#row[2024 – present][*Senior Data Scientist*, Fabricated Health Analytics. Forecasting of clinic
demand and no-show risk. Models in scikit-learn and XGBoost, tracked with MLflow and served on Amazon
SageMaker. I built a retrieval-augmented generation prototype over internal guidelines using large
language models and wrote the evaluation that showed where it should not be trusted.]
#row[2022 – 2024][*Data Scientist*, Orchard Lane Insurance (fictional). Pricing and fraud models;
A/B test design. Natural language processing of claim notes with PyTorch and Hugging Face
transformers. Features computed in Spark, orchestrated with Airflow.]
#row[2021 – 2022][*Postdoctoral researcher*, Mockville Institute of Technology. Bayesian hierarchical
models of air quality in Stan and R.]

== Education
#row[2017 – 2021][*PhD in Statistics*, Mockville Institute of Technology. Thesis: _Partial pooling
for sparse sensor networks._]
#row[2015 – 2017][*MSc in Applied Mathematics*, University of Faketon.]
#row[2012 – 2015][*BSc in Physics*, University of Faketon.]

== Technical skills
*Programming:* Python (NumPy, pandas, SciPy, matplotlib), R (tidyverse, ggplot2), SQL, some Julia and
MATLAB from my student years. \
*Tools:* Git, Docker, Jupyter, LaTeX, Linux.

== Teaching
Teaching assistant for Probability I and Regression Analysis (2018 – 2020). Guest lectures on
reproducible research.

== Selected publications
+ A. Dummett and N. Body. Borrowing strength across sparse monitors. _Journal of Imaginary
  Statistics_, 12(3), 2021.
+ A. Dummett. When the simple baseline wins: a note on forecasting attendance. _Proceedings of the
  Fictitious Workshop on Applied Data Science_, 2023.

== Languages and interests
English and Greek (native), French (reading). Choral singing, sea swimming, and crosswords.
