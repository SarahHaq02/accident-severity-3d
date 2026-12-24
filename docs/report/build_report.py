"""Write docs/report/report.pdf. The numbers are read from the saved results, never typed by hand.
python docs/report/build_report.py   (needs Google Chrome). The names of the group go into docs/report/names.txt."""
from report_tools import *

TITLE = "Voting Language Model Agents or One Neural Network? Two Papers on Road Accident Severity, Rebuilt and Compared"
names = HERE / "names.txt"; names = names.read_text(encoding="utf-8").strip() if names.exists() else "Submitted by: ________________________"
eq, lim, var = c["equal_balance"], m["agent_limits"], m["variants"]; aeq, beq = eq["MARBLE, our fine-tuned agents"], eq["CNN-BiLSTM-Attention"]
ready = c["ready_made_answers"]; lead = c["lead_of_a_95"]; rng = lambda r: f"{r[0] * 100:.0f} to {r[1] * 100:.0f}"; seconds = lambda ms: f"{ms / 1000:.1f} seconds" if ms > 1000 else f"{ms:.0f} ms"
ag = read("agreement"); agr, agt = ag["real"], ag["test"]      # src/agreement.py: how often the two models give different answers

SUMMARY = f"""Model A is ahead: {pct(a['real_accuracy'])} against {pct(b['real_accuracy'])} accuracy on random accidents, and {pct(aeq['accuracy'])} against {pct(beq['accuracy'])} on a balanced test when both are trained with equal shares of every severity.
Its lead comes from the decision trees; the language models change few answers. On random accidents it is no more accurate than always answering "severity 2" ({pct(m['baseline_real']['accuracy'])}), but it finds rare accidents that this rule misses. We could not reach the numbers in either paper, and we show why."""

B_SETUP = f"""Training stopped when the validation macro F1 had not improved for 15 rounds, after {b['epochs']} rounds and {b['train_minutes']:.0f} minutes. Two points are our own choice. The paper trains on the squared error of the risk value only; we add
cross-entropy, so that the network also learns a probability for each severity (Section 5 shows the effect). The paper does not say how far it balances the data. We use shares of 6, 57, 27 and 10 percent, exactly the shares that the class weights give to Model A, and repeat the test with four equal shares."""

minus = lambda v: f"{v:.0f}".replace("-", "\u2212")
RESULT_TEXT = f"""<p>On random accidents, as in real traffic, Model A is clearly better: {pct(a['real_accuracy'])} accuracy and an MAE of {f3(a['real_mae'])}, against {pct(b['real_accuracy'])} and {f3(b['real_mae'])}. Accuracy alone is misleading here: always answering "severity 2" would be right {pct(m['baseline_real']['accuracy'])} of the time on the same accidents. But that rule finds no rare accident, so its macro F1 is only {f3(m['baseline_real']['macro_f1'])}, against {f3(a['real_macro_f1'])} for Model A and {f3(b['real_macro_f1'])} for Model B. On the balanced test the two are level (Table 2): the lead of Model A is between
{minus(lead['test'][0] * 100)} and {lead['test'][1] * 100:.0f} points, so it could be chance. Model B finds more accidents of severity 4 ({pct(b['recall_per_severity'][3], 0)} against {pct(a['recall_per_severity'][3], 0)}, Figure 3), but it also calls many ordinary accidents severe.</p>
<p>The balance of the training data matters more than the choice of the model. With four equal shares, both find far more rare accidents and Model A leads the balanced test as well, but both then lose accuracy in real traffic.</p>"""

AGENT_TEXT = f"""<p>Hardly. With all training data, the agents change {pct(c['changed_by_agents']['real'])} of the answers on random accidents, and the accuracy with and without them differs by less than one point in every test (Table 2). On its own, a fine-tuned agent is right {min(c['agents']['fine-tuned'].values()) * 100:.0f} to {max(c['agents']['fine-tuned'].values()) * 100:.0f}% of the time on the balanced test, not far above guessing.</p>
<p>The ready-made 1.7B model makes things worse. Its reply could not be read in {sum(v[0] for v in ready.values())} of {4 * c['ready_accidents']} cases, mostly because it wrote a few sentences and never gave the severity in the requested form. The temporal agent failed {ready['temporal'][0]} of {c['ready_accidents']} times.</p>"""

CLAIM_TEXT = f"""<p>We also checked how much the data can give at best. XGBoost received only the columns of one agent and 7,000 accidents per severity, 14 times more than in Paper A. On the balanced test it reached {pct(lim['environment'], 0)} with weather and light, {pct(lim['infrastructure'], 0)} with the road, {pct(lim['spatial'], 0)} with the place,
{pct(lim['temporal'], 0)} with the time, and {pct(lim['all together'], 0)} with everything together.</p>"""

ABLATION_TEXT = f"""<p>We repeated the ablation test of Paper B with less training. The complete network has the best macro F1, as in the paper, but the gaps are small, and simple global attention does not help. MAE tells another story: the BiLSTM alone has the lowest one, because it answers "severity 2" more often.
With squared error only, as the paper describes it, the macro F1 falls to {f3(var['mse_part']['macro_f1'])}. With only the 15 strongest inputs it is {f3(var['top15']['macro_f1'])} instead of {f3(var['both_part']['macro_f1'])}, which supports the paper's claim that few inputs are enough.</p>"""
ABLATION = [[n, f3(var[k]["macro_f1"]), f3(var[k]["mae"]), p] for n, k, p in (("CNN only", "only_cnn", "0.7569"), ("BiLSTM only", "only_bilstm", "0.7754"), ("CNN and BiLSTM", "cnn_bilstm", "0.7936"), ("With global attention", "global", "0.8029"), ("Complete (spatial and temporal attention)", "both_part", "0.8134"), ("Complete, squared error only", "mse_part", ""), ("Complete, 15 strongest inputs", "top15", ""))]

SHAP_TEXT = """<p>SHAP [7] splits every answer into the shares of the inputs. The two models agree: month and place matter most, then the road type, the time of day and the weather. The month should not be read as a cause. The way accidents are reported changed over the years, and some months are more common in some years. DeepSHAP in the SHAP library
does not support LSTM layers, so for Model B we used expected gradients from the same library.</p>"""

DISCUSSION = f"""<h3>Which approach is better?</h3>
<p>For this task and this data, the tree agent of Model A. It is accurate, takes {m['ms_xgboost']:.0f} ms and fits in {m['size_xgboost']:.0f} MB. The complete Model A needs {seconds(a['ms_single'])} and {a['size_mb']:.0f} MB for almost the same answers. What the agents do add is a view of the votes, which shows a user which topics point to a serious accident.
Model B is by far the smallest, but it is less accurate and takes longer to train than the trees. This fits an earlier study in which tree models beat neural networks on ordinary tables [9].</p>
<h3>Why are our numbers lower than Paper A's?</h3>
<ul><li><b>The facts are not enough.</b> Decision trees with all inputs stop at {pct(lim['all together'], 0)}. An agent sees only a part of these facts, and a vote cannot add information.</li>
<li><b>We leave out later information.</b> Table III of the paper lists "travel distance" as an input of the spatial agent. If this is the distance column of US Accidents, it is the length of road affected by the accident, which is known only afterwards.</li>
<li><b>The training of the language models is unclear.</b> A note under Table I says that the best model was fine-tuned for the agents; the text says there was no tuning on the dataset. The training examples are not described.</li>
<li><b>One result is hard to explain.</b> Without the environment agent the paper's accuracy falls from 89.5% to 22.5%, below guessing if the test is balanced, although this agent has only 1.5 of 7.7 vote weights. In our version the accuracy stays the same.</li></ul>
<h3>Why are our numbers different from Paper B's?</h3>
<ul><li><b>The inputs do not match the dataset.</b> The paper cites US Accidents, but 16 names in its Table 2, such as PERSONCOUNT, INJURIES and FATALITIES, are not columns of that dataset. We found all of them in the description of the collision records of Seattle [8]. The number of injuries and deaths would give the severity away.</li>
<li><b>MAE needs a baseline.</b> On our test accidents, always answering severity 2 gives an MAE of {f3(m['baseline']['mae'])}, lower than the 0.2683 in the paper. In the years the paper used (2016 to 2020) the same rule gives 0.325. For the British data, the class counts printed in the paper give about 0.17 for always answering "slight"; its model has 0.2475.</li>
<li><b>The setup differs.</b> We split at random, the paper by time. We use 800,000 rows, removed repeated reports, and predict four levels.</li></ul>
<p>These points do not prove that the papers are wrong. They show which details would be needed to repeat their results.</p>
<h3>Limits of our work</h3>
<ul><li>We found no public code or trained models for either paper. Both models are our own versions, built from the text of the papers and trained by us, so the results describe these versions and not the original programs.</li><li>Our language model is about five times smaller than the paper's, and learned from 2,000 accidents only.</li><li>The 1.7B model was tested on {c['ready_accidents']} accidents, in 4-bit form, so its result is rough.</li><li>Both models miss most accidents of severity 4. They are not good enough for real safety decisions.</li><li>A random split is easier than predicting future years.</li></ul>"""

AGREE_TEXT = f"""<p>The website marks every accident on which the two models choose different severities (Section 7), so we measured how often this happens. In real traffic they disagree on {pct(agr['disagree'])} of the accidents, and on {pct(agt['disagree'])} of the balanced test. Most disagreements are small: {pct(agr['split_one_level'], 0)} are one level apart, and in {pct(agr['split_b_higher'], 0)} of them Model B gives the higher severity.
Agreement is a useful signal. When both give the same answer, it is right {pct(agr['agree_right'])} of the time in real traffic and {pct(agt['agree_right'])} on the balanced test, more than the {pct(a['real_accuracy'])} and {pct(a['accuracy'])} of Model A on all accidents. When they disagree in real traffic, Model A is usually the one that is right (Table 7).</p>"""
AGREE = [[n, pct(s["disagree"]), pct(s["agree_right"]), pct(s["split_a_right"]), pct(s["split_b_right"]), pct(s["split_neither"])] for n, s in (("Real traffic (3,000)", agr), ("Balanced test (1,000)", agt))]

SYSTEM = f"""<h3>Hugging Face</h3>
<p>The trained files are published on the Hugging Face Hub: the XGBoost trees with the scaling of the inputs, the Model B network, and the LoRA adapter that the four agents share. One Gradio app [10] on a Hugging Face Space loads both models and offers three API calls.
<code>/predict</code> takes one accident (place, month, weekday, hour, weather, road type, nearby features and six weather values) and returns, for each model, the severity, how the answer is spread over the four severities (for Model A the shares of the vote) and the average severity, together with the five votes of Model A. It runs on the processor.
<code>/predict_gpu</code> does the same with the language model on a graphics card. <code>/predict_day</code> repeats the accident for all 24 hours and sends each hour as soon as it is ready.
The input is prepared by the same code as the training data. Any program can call the API, for example with <code>gradio_client</code>; the README gives an example. No token or password is stored in the code: files were uploaded from our own computer after logging in there.</p>
<p><b>Waiting time.</b> Model B answers in about 5 ms. The four agents of Model A need about 2.5 to 3 seconds together on the processor, so they set the waiting time. The app therefore keeps every agent's answer together with its exact question. An agent reads its question in one pass and does not sample, so the same question always gets the same answer, and a kept answer can be given again at once.
When the user changes only the hour or the weather, only the agents whose facts changed get a new question. Measured on the live Space, from the request of the page to the answer: about 3.7 seconds for a new place, about 1.5 seconds when only the hour changes, and about 1.3 seconds for the same question again, almost all of it the way over the internet. The whole day of <code>/predict_day</code> takes about 22 seconds.</p>
<h3>The Three.js website</h3>
<p>The website is built with Three.js [11] and runs on a second, static Space. It opens on the whole Earth seen from space, in a slowly moving solar system: NASA's Blue Marble and Black Marble pictures for day and night, the snow cover and plant growth of the chosen month from NASA MODIS, heights from SRTM, the Milky Way from NASA's Deep Star Maps, the 8,404 stars of the Yale Bright Star Catalogue, the Moon on its orbit, drifting planets and now and then a shooting star.
The sun stands where it would at the chosen month and hour, and the clouds follow the chosen weather. Zooming in turns the view into a tilted close look at the chosen place. The planets and the Moon are only decoration: their sizes, distances and speeds are not to scale.</p>
<p>On the left, an "Accident report" card holds the inputs: the place (a click on the globe or a state from a list), date and time, weather, road type and nearby features. After every change the page calls <code>/predict</code>. The card then shows the severity of each model, a third row with the average severity of the past accidents in the same half-degree cell, and an AGREE or DISAGREE stamp.
On the right, a 24-hour dial shows the chosen hour. Its play button calls <code>/predict_day</code>, moves the sun hour by hour and fills the dial with the answers of both models, red where they disagree (Figure 5); the same numbers can be opened as a table. Another button lights 90,000 real accidents from the dataset at their own place, each in its own hour of the day, for all years or for one year.</p>
<p>"Watch the crash" flies the camera down through the clouds to a road at the place (Figure 6, left). The land around it (desert, dry land, green land or forest, a city, snow) is read from the same NASA pictures. A crash that fits the chosen conditions plays there. It is calculated by a small physics model and is only an example, not part of the answer.
After the crash, traffic queues behind the wreck and an ambulance arrives. Over the queue, one line per model shows its answer on a shared scale from 1 to 4. The length stands for the severity level, not for minutes, because the end times in the data are mostly default values. A white column on each model's scale shows the average severity of the past accidents at the place, and five balls above Model A show its votes.
The LIVE button puts the viewer at the roadside at eye height (Figure 6, right). Normal traffic drives past, then the same kind of crash happens in front of the viewer in real time, and an ambulance comes with its siren. The viewer can look around and walk; a small card shows the answers of both models and of the past accidents.</p>
<p><b>Smooth on a laptop.</b> The page has to run on a laptop whose graphics chip is part of the processor (Intel UHD 630). Three changes made the biggest difference. The road scene is prepared in the background while the Earth is shown, a few graphics programs at a time and never while the user turns or zooms the globe.
Finding a crash that stays on the road and in view takes up to 90 runs of the physics, so a separate browser thread does this as soon as the conditions are known. Anything new on the road is prepared while clouds cover the picture during the fall.
On this chip the globe now keeps about 57 frames per second without visible pauses; before, it stopped for up to two seconds after the page had opened. The crash scene runs at about 40 to 50 frames per second, the same as before.</p>
<p>All answers come live from the API; no answer is written into the page. A status light shows when the models are working. If the Space is asleep, the page says so and keeps trying while it wakes up; other errors are shown as a short message. The user can rotate the globe by dragging, zoom with the wheel or buttons, and hover over places and the dial. The Results and Method parts of the page show the measures and the main differences from this report.</p>"""

LINKS = """<p><b>Links.</b> Website: <a href="https://huggingface.co/spaces/GojoSatoru135/accident-severity-globe">huggingface.co/spaces/GojoSatoru135/accident-severity-globe</a>. Code: <a href="https://github.com/SarahHaq02/accident-severity-3d">github.com/SarahHaq02/accident-severity-3d</a>.
API: <a href="https://huggingface.co/spaces/GojoSatoru135/accident-severity">huggingface.co/spaces/GojoSatoru135/accident-severity</a>. Models: <a href="https://huggingface.co/GojoSatoru135/accident-severity-models">huggingface.co/GojoSatoru135/accident-severity-models</a>.</p>"""

CONCLUSION = f"""<p>We rebuilt two different ideas for one problem and tested them on the same accidents. The voting system was more accurate than the neural network, but only because of its decision trees; four fine-tuned language models added a readable vote and no accuracy. The neural network is small and fast and finds slightly more of the worst accidents. When the two agree, they are right more often than either model alone, so the website shows where they disagree.
Neither came near the published numbers, and a simple check of the data suggests that 89.8% cannot be reached with facts known at the time of the accident. The next useful step is better data, such as traffic volume and vehicle speed, and not a larger model.</p>"""

REFERENCES = ["K. U. Qasim and J. Zhang, \"MARBLE: A Multi-Agent Rule-Based LLM Reasoning Engine for Accident Severity Prediction,\" <i>IEEE Transactions on Intelligent Transportation Systems</i>, vol. 27, 2026, doi: 10.1109/TITS.2026.3715630. Free text: arXiv:2507.04893.",
    "Y. Pei, Y. Wen and S. Pan, \"Road Traffic Accident Risk Prediction and Key Factor Identification Framework Based on Explainable Deep Learning,\" <i>IEEE Access</i>, vol. 12, pp. 120597-120611, 2024, doi: 10.1109/ACCESS.2024.3451522.",
    "S. Moosavi, M. H. Samavatian, S. Parthasarathy and R. Ramnath, \"A Countrywide Traffic Accident Dataset,\" arXiv:1906.05409, 2019. Data: US Accidents (2016 to 2023), CC BY-NC-SA 4.0.",
    "T. Chen and C. Guestrin, \"XGBoost: A Scalable Tree Boosting System,\" in <i>Proc. KDD</i>, 2016, pp. 785-794.",
    "Hugging Face, SmolLM2-360M-Instruct and SmolLM2-1.7B-Instruct, language models, Apache 2.0, huggingface.co/HuggingFaceTB.",
    "E. J. Hu et al., \"LoRA: Low-Rank Adaptation of Large Language Models,\" in <i>Proc. ICLR</i>, 2022.",
    "S. M. Lundberg and S.-I. Lee, \"A Unified Approach to Interpreting Model Predictions,\" in <i>Proc. NeurIPS</i>, 2017.",
    "Seattle Department of Transportation, \"Collisions, All Years,\" data description, seattle.gov.",
    "L. Grinsztajn, E. Oyallon and G. Varoquaux, \"Why Do Tree-Based Models Still Outperform Deep Learning on Typical Tabular Data?,\" in <i>Proc. NeurIPS</i>, 2022.",
    "A. Abid et al., \"Gradio: Hassle-Free Sharing and Testing of ML Models in the Wild,\" arXiv:1906.02569, 2019.",
    "Three.js, version 0.170, MIT licence, threejs.org."]
HELP = "Other software: PyTorch, scikit-learn, Transformers, PEFT, bitsandbytes, pandas and NumPy. Earth pictures by NASA (Blue Marble, Black Marble, MODIS and SRTM through NASA GIBS), the Milky Way and the Moon by the NASA Scientific Visualization Studio (all public domain), stars from the Yale Bright Star Catalogue, clouds and planets by Solar System Scope (CC BY 4.0), 3D models by Open Robotics, skies by Poly Haven and sounds from OpenGameArt (all CC0). An AI assistant (Claude) helped to write the code and this report."

P = []
add = P.append
add(f'<h1>{TITLE}</h1><p class="by">{html.escape(names)}</p>')

add(f"""<div class="abs"><p><b>Summary.</b> We rebuilt two IEEE papers that predict how serious a road accident will be: MARBLE (2026), in which a tree model and four small language models vote,
and a CNN-BiLSTM-Attention network (2024). Both were trained by us and tested on the same accidents from the US Accidents dataset. {SUMMARY}</p></div>""")

add("""<h2>1. Introduction</h2>
<p>When an accident is reported, the control room does not yet know how badly it will disturb the road. A good early estimate helps to send the right number of people and to warn other drivers. The task in this project is to predict
the severity of an accident, a number from 1 to 4, from what is known at that moment: the place, the time, the weather and the road.</p>
<p>The task is hard for two reasons. The severe cases are rare, so a model can look accurate while it misses them. And the most useful facts, such as speed or the number of vehicles, are not in the data. Two recent IEEE papers report high scores
in spite of this, with very different ideas. We asked two questions: which idea works better when both get the same data, and can their numbers be reached?</p>
<p>Severity here means the effect on traffic (1 is a short delay, 4 a long one), not injuries.</p>""")

add("""<h2>2. Summary of the two papers</h2>
<h3>Paper A: MARBLE, a multi-agent system with rules [1]</h3>
<p><b>Problem.</b> The authors argue that one large language model gets confused when it receives dozens of table columns at once, while classical models overfit the common classes.</p>
<p><b>Method.</b> The accident is split into topics. Each topic goes to its own small language model (1 to 3 billion parameters), which reads the facts as text, reasons step by step, and returns a severity, a confidence and a reason. A tree ensemble sees all
columns and votes too. A coordinator with fixed rules adds the votes: weight times confidence, with an extra factor of 1.2 for the rare severities 1 and 4 (Figure 1). If the tree model is very sure, it decides alone.</p>""")
add(figure(f'<svg viewBox="0 0 662 182">{council()}</svg>', "Model A, after MARBLE. The number on each line is the weight of that vote in the paper."))
add("""<p><b>Data and results.</b> 150,000 rows of US Accidents and 180,000 of the British STATS19 records. The best version uses SmolLM2-1.7B and reports 89.8% accuracy and an F1 of 0.89 on the US data. The paper's own baselines, trained on 500 accidents per severity, reach 42.0% to 47.3%.</p>
<h3>Paper B: CNN-BiLSTM-Attention with DeepSHAP [2]</h3>
<p><b>Problem.</b> Prediction and the search for causes are usually done in separate studies. The authors want one framework that predicts the risk and also explains it.</p>
<p><b>Method.</b> One neural network (Figure 2). Spatial attention gives each input a weight, a one-dimensional CNN finds patterns in neighbouring inputs, a two-layer BiLSTM reads them in both directions, and temporal attention decides which steps matter. The output is a risk value,
trained with squared error. SMOTE and random under-sampling balance the training data. DeepSHAP then ranks the inputs, and the network is trained again with only the 15 strongest.</p>""")
add(figure(f'<svg viewBox="0 0 662 58">{flow([("Inputs", "37 numbers"), ("Spatial", "attention:|weight per input"), ("1D CNN", "32 filters, size 3,|pooling"), ("BiLSTM", "2 layers, 64 units,|both directions"), ("Temporal", "attention:|weight per step"), ("Output", "severity 1 to 4|and risk value")], B)}</svg>', "Model B, after Pei et al. (their Figure 2 and Table 3)."))
add("""<p><b>Data and results.</b> British records from 2005 to 2018 (more than two million accidents) and US data from 2016 to 2020, split by time into 60, 20 and 20 percent. On the US data the paper reports a mean absolute error (MAE) of 0.2683 and an F1 of 0.8305; on the British data 0.2475 and 0.8476.</p>""")

add("<h2>3. Comparison of the papers</h2>")
add(table("The two papers side by side.", ["", "Paper A: MARBLE", "Paper B: CNN-BiLSTM-Attention"], [
    ["Source", "IEEE Transactions on Intelligent Transportation Systems, 2026", "IEEE Access, 2024"],
    ["Motivation", "Rare classes, and language models that lose track of long tables", "Prediction and explanation are studied separately"],
    ["Approach", "Many small experts and fixed voting rules", "One network trained from start to end"],
    ["Rare severities", "Extra factor of 1.2 and lower limits in the voting rules; no resampling", "SMOTE and random under-sampling, higher risks weigh more in the loss"],
    ["Data", "US Accidents (150,000) and UK STATS19 (180,000)", "UK road safety data (over 2 million) and US data, 2016 to 2020"],
    ["Metrics", "Accuracy, precision, recall, F1", "MAE, precision, recall, F1"],
    ["Reported, US data", "Accuracy 89.8%, F1 0.89", "MAE 0.2683, F1 0.8305"],
    ["Explanation", "Each agent writes its reason", "DeepSHAP ranks the inputs"],
    ["Size and cost", "Four calls to a 1.7-billion-parameter model for each accident, limit of 8 seconds", "Small network; size not reported. Trained on a GTX 4060, 100 or 200 rounds"],
    ["Strengths", "Readable reasons; an agent can be replaced without training the rest", "Fast; tested on two countries; ten baselines and an ablation test"],
    ["Limitations", "Slow; depends on language models that keep to the format; the override rule is not fully described", "Hard to read inside; split and balancing are described only in part; its US input list does not match the dataset it cites (Section 6)"],
    ["Public code", "None found; the SmolLM2 weights are public", "None found"]]))

add(f"""<h2>4. Experimental setup</h2>
<h3>Data</h3>
<p>US Accidents [3] has 7,728,394 rows from 2016 to 2023. The same accident is often reported more than once, so we removed 633,143 rows with the same minute and place. From the rest we took one million rows: 800,000 for training, 100,000 for validation and 100,000 for testing.
Both models get the same 37 numbers, made from place, time, weather, road type and twelve nearby features such as junctions and traffic signals.</p>
<p>We left out everything that is known only afterwards: the length of the traffic jam, the end time and the written description. Using them would give the answer away. The name of the reporting source is left out too.</p>
<h3>Model A</h3>
<p>The tree agent is XGBoost [4], trained on all 800,000 rows (up to 800 trees of depth 9, stopped early on the validation rows). Our graphics card (GTX 1050 Ti, 4 GB) is too small to train the paper's 1.7B language model, so we fine-tuned its smaller sister, SmolLM2-360M [5], with LoRA [6] on 2,000 accidents (8,000 questions, one per agent). We also tested the paper's 1.7B model without training, with
step-by-step reasoning as in the paper. The voting rules follow equations 10 to 26. The paper names two limits for the override (0.75 and 0.8) but not when each applies; we read it as 0.75 if an agent agrees and 0.8 if none does.</p>
<h3>Model B</h3>
<p>Layers, dropout, optimiser, learning rate and regularisation follow Table 3 of the paper. SMOTE and under-sampling are applied to the training rows only. {B_SETUP}</p>
<h3>How we test</h3>
<ul><li><b>Balanced test:</b> 1,000 test accidents, 250 of each severity. Here a guess is right 25% of the time.</li>
<li><b>Real traffic:</b> 3,000 random test accidents. Severity 2 is {pct(m['baseline']['accuracy'])} of all accidents, so a model that always answers 2 already looks good here.</li>
<li><b>Full test:</b> all 100,000 test accidents, for the parts that are fast enough: XGBoost and Model B.</li></ul>
<p>We report accuracy, macro F1 (the average F1 of the four severities, so rare ones count as much as common ones), MAE in severity levels, time for one prediction on the laptop's processor, and file size. For accuracy we give a 95% range from 1,000 bootstrap samples.</p>""")

row = lambda n, s: [n, f"{pct(s['accuracy'])} ({rng(s['accuracy_95'])})", f3(s["macro_f1"]), f3(s["mae"]), f"{pct(s['real_accuracy'])} ({rng(s['real_accuracy_95'])})", f3(s["real_macro_f1"]), f3(s["real_mae"])]
add("<h2>5. Results</h2><h3>Main comparison</h3>" + RESULT_TEXT)
add(table("Both models on the balanced test (left) and on random accidents (right). In brackets: 95% range of the accuracy.", ["", "Balanced: accuracy", "Macro F1", "MAE", "Real traffic: accuracy", "Macro F1", "MAE"],
          [row("Model A: MARBLE", a), row("Its decision trees alone", xgb), row("Model B: CNN-BiLSTM-Attention", b), row("Model A, equal shares", aeq), row("Its decision trees, equal shares", eq["XGBoost alone"]), row("Model B, equal shares", beq),
           ["Always answer severity 2", "25.0%", "0.100", "1.000", pct(m["baseline_real"]["accuracy"]), f3(m["baseline_real"]["macro_f1"]), f3(m["baseline_real"]["mae"])]], "n"))
size = lambda v: f"{v:.2f} MB" if v < 1 else f"{v:.0f} MB"
add(table("Cost of one prediction on the processor of a laptop, and the full test of 100,000 accidents.", ["", "Time", "Size", "Full test: accuracy", "Macro F1", "MAE"], [
    ["Model A", f"{a['ms_single'] / 1000:.1f} s" if a["ms_single"] > 1000 else f"{a['ms_single']:.0f} ms", size(a["size_mb"]), "too slow", "", ""],
    ["Model A without agents (XGBoost)", f"{m['ms_xgboost']:.1f} ms", size(m["size_xgboost"]), pct(full["xgboost"]["accuracy"]), f3(full["xgboost"]["macro_f1"]), f3(full["xgboost"]["mae"])],
    ["Model B", f"{b['ms_single']:.1f} ms", size(b["size_mb"]), pct(full["model_b"]["accuracy"]), f3(full["model_b"]["macro_f1"]), f3(full["model_b"]["mae"])],
    ["Always answer severity 2", "", "", pct(m["baseline"]["accuracy"]), f3(m["baseline"]["macro_f1"]), f3(m["baseline"]["mae"])]], "n"))
add(figure(bars([(f"Severity {k + 1}", [(A, a["recall_per_severity"][k]), (B, b["recall_per_severity"][k])]) for k in range(4)], 1, pct), "Share of the accidents of each severity that each model finds (250 of each)."))

add("<h3>Do the language model agents help?</h3>" + AGENT_TEXT)
s100 = "same 100"
add(table("The paper's setting: the tree agent (gradient boosting) sees only 500 accidents per severity. Average of five runs.", ["", "Accuracy", "Macro F1", "MAE"], [
    [n, pct(sd[k]["accuracy"]), f3(sd[k]["macro_f1"]), f3(sd[k]["mae"])] for n, k in (
        ("Trees alone, 1,000 accidents", "Gradient Boosting alone"), ("MARBLE with our fine-tuned agents, 1,000 accidents", "MARBLE, our fine-tuned agents"),
        (f"Trees alone, the {c['ready_accidents']} accidents of the 1.7B test", f"Gradient Boosting alone, {s100}"), (f"MARBLE with the ready-made 1.7B model, same {c['ready_accidents']}", f"MARBLE, ready-made agents, {s100}"))], "n"))

add("<h3>Our numbers and the numbers in the papers</h3>" + CLAIM_TEXT)
add(table("Claimed and measured. Our numbers are from the balanced test unless stated.", ["", "Paper", "Ours"], [[x, y, z] for x, y, z in m["claims"]]))

add("<h3>Parts of Model B</h3>" + ABLATION_TEXT)
add(table("Model B with parts switched off, 12 training rounds each, full test of 100,000. The paper's F1 is its own measure on its own split.", ["", "Macro F1", "MAE", "Paper: F1, 100 rounds"], ABLATION, "n"))

shap = m["shap"]; other = {k: v for k, _, v in shap["model_b"]}; top = sorted(((n, v, other[k]) for k, n, v in shap["model_a"]), key=lambda t: -t[1] - t[2])[:10]
add("<h3>What the models look at</h3>" + SHAP_TEXT)
add(figure(bars([(n, [(A, x), (B, y)]) for n, x, y in top], max(max(t[1:]) for t in top), pct, height=9), "Share of all influence on the answer (SHAP), ten strongest inputs. For Model A this is the tree agent."))

add("<h3>When do the two models disagree?</h3>" + AGREE_TEXT)
add(table("Agreement of the two models on the same accidents. The last three columns count only the accidents on which they disagree.", ["", "Models disagree", "Right when both agree", "Disagree: A right", "B right", "Neither"], AGREE, "n"))

add("<h2>6. Discussion</h2>" + DISCUSSION)
add("<h2>7. Deployment and the website</h2>" + SYSTEM)
add(figure('<img src="globe.jpg" alt="The whole Earth in the solar system, the accident report card with the AGREE stamp and the filled 24-hour dial">', "The start view for a rainy Wednesday in July on a street in Illinois, while the time-lapse plays (here about 5 am). The dial is filled for the whole day: inner ring Model A, outer ring Model B, red dots where they disagree, which happens in 17 of the 24 hours. At 5 am both models say 2, so the card shows AGREE; at midnight Model A says 2 and Model B says 4."))
add(figure('<div style="display:flex;gap:2%"><img src="crash.jpg" style="width:49%" alt="The crash platform with the queue lines of both models, the past-data columns and the five votes of Model A"><img src="live.jpg" style="width:49%" alt="The LIVE street view of the same crash at eye height, with the answer card"></div>', "The same accident at 5 am. Left: after &ldquo;Watch the crash&rdquo;. The lines over the queue show the severity of each model from 1 to 4, the white columns the past accidents at this place, and the five labelled balls above Model A its votes. Right: the LIVE view of the same crash from the roadside. The crash is only an example of these conditions."))
add(LINKS)
add("<h2>8. Conclusion</h2>" + CONCLUSION)
add("<h2>References</h2><ol class='refs'>" + "".join(f"<li>{r}</li>" for r in REFERENCES) + f"</ol><p class='help'>{HELP}</p>")
make_pdf(TITLE, P)
